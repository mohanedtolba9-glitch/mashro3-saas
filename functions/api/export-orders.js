import {fail,userFrom,getStore} from "./_lib.js";
import {storeAllows} from "./_plan-catalog.js";
import {buildXlsx} from "./_xlsx.js";

/* The merchant's own orders as a real .xlsx.
 *
 * The store comes from the session, never from the request: a merchant exporting
 * their orders cannot ask for another store's, and a request that names one is
 * ignored rather than trusted. The filter the merchant has on screen travels as
 * plain query parameters (status, a date range, the columns they want), and every
 * one of them narrows the same session-scoped query.
 */

const STATUSES = ["new", "confirmed", "preparing", "shipped", "completed", "cancelled"];
const STATUS_AR = {new:"جديد",confirmed:"مؤكد",preparing:"قيد التجهيز",shipped:"تم الشحن",completed:"مكتمل",cancelled:"ملغي"};
const STATUS_EN = {new:"New",confirmed:"Confirmed",preparing:"Preparing",shipped:"Shipped",completed:"Completed",cancelled:"Cancelled"};
const PAYMENT_AR = {unpaid:"غير مدفوع",awaiting_transfer:"بانتظار التحويل",paid:"مدفوع",refunded:"مسترد"};
const PAYMENT_EN = {unpaid:"Unpaid",awaiting_transfer:"Awaiting transfer",paid:"Paid",refunded:"Refunded"};

const MAX_ROWS = 5000;

/* A date the browser sent as an ISO instant. Anything else is ignored rather
 * than guessed: a half-parsed range would export the wrong orders silently. */
function instant(value) {
  if (!value) return null;
  const text = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(text)) return null;
  const time = Date.parse(text.length === 10 ? text + "T00:00:00Z" : text);
  return Number.isFinite(time) ? time : null;
}

/* created_at is stored as UTC text; the comparison is done in the same shape so
 * SQLite can use it directly. */
const utcText = ms => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

/* The merchant's local clock, as an offset in minutes east of UTC, so the file
 * shows the same times the dashboard shows. It only formats their own data. */
function offsetMinutes(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > 840) return 0;
  return Math.round(number);
}

function localStamp(createdAt, offset) {
  const time = Date.parse(String(createdAt).replace(" ", "T") + "Z");
  if (!Number.isFinite(time)) return String(createdAt || "");
  const shifted = new Date(time + offset * 60000);
  const pad = number => String(number).padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
}

export async function onRequestGet({request,env}){
  const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
  const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
  if(!storeAllows(store,"csv-export"))return fail("تصدير البيانات متاح في الباقة المدفوعة (بداية أو أعلى).",403);
  const url=new URL(request.url);
  const lang=url.searchParams.get("lang")==="en"?"en":"ar";
  const status=String(url.searchParams.get("status")||"all");
  if(status!=="all"&&!STATUSES.includes(status))return fail("حالة الطلب غير معروفة");
  const from=instant(url.searchParams.get("from")),to=instant(url.searchParams.get("to"));
  if(url.searchParams.get("from")&&from===null)return fail("تاريخ البداية غير صحيح");
  if(url.searchParams.get("to")&&to===null)return fail("تاريخ النهاية غير صحيح");
  if(from!==null&&to!==null&&from>to)return fail("تاريخ البداية بعد تاريخ النهاية");
  const offset=offsetMinutes(url.searchParams.get("tz"));

  const where=["o.store_id=?"],args=[store.id];
  if(status!=="all"){where.push("o.status=?");args.push(status)}
  if(from!==null){where.push("o.created_at>=?");args.push(utcText(from))}
  if(to!==null){where.push("o.created_at<?");args.push(utcText(to))}
  const clause=where.join(" AND ");

  const orders=await env.DB.prepare(
    "SELECT o.id,o.order_number,o.created_at,o.customer_name,o.customer_phone,o.status,o.payment_status,o.total," +
    "(SELECT COALESCE(SUM(unit_price*quantity),0) FROM order_items WHERE order_id=o.id) AS subtotal " +
    "FROM orders o WHERE "+clause+" ORDER BY o.created_at DESC LIMIT "+MAX_ROWS
  ).bind(...args).all();
  const rows=orders.results||[];
  const items=rows.length?await env.DB.prepare(
    "SELECT oi.order_id,oi.product_name,oi.variant_label,oi.quantity,oi.unit_price FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE "+clause+" ORDER BY o.created_at DESC, oi.rowid ASC"
  ).bind(...args).all():{results:[]};

  const itemsByOrder=new Map();
  for(const item of items.results||[]){
    const label=item.variant_label?` (${item.variant_label})`:"";
    const line=`${item.product_name}${label} × ${Number(item.quantity)}`;
    const list=itemsByOrder.get(item.order_id)||[];
    list.push(line);
    itemsByOrder.set(item.order_id,list);
  }

  const headers=lang==="ar"
    ?["رقم الطلب","التاريخ","اسم العميل","الهاتف","المنتجات","الإجمالي قبل التوصيل","الخصم","التوصيل","الإجمالي","حالة الطلب","حالة الدفع"]
    :["Order number","Date","Customer","Phone","Items","Subtotal","Discount","Delivery","Total","Status","Payment status"];
  const columns=[{header:headers[0],width:12,kind:"number"},{header:headers[1],width:18},{header:headers[2],width:22},{header:headers[3],width:16},{header:headers[4],width:44},{header:headers[5],width:14,kind:"number"},{header:headers[6],width:10,kind:"number"},{header:headers[7],width:12,kind:"number"},{header:headers[8],width:12,kind:"number"},{header:headers[9],width:12},{header:headers[10],width:14}];
  const body=rows.map(order=>{
    const subtotal=Number(order.subtotal||0),total=Number(order.total||0);
    /* No order-level discount exists yet, so the column is 0 today and the
       delivery line is what the total carries above the items. Both come from
       the stored numbers rather than a re-calculation. */
    const discount=0,delivery=Math.max(0,total-subtotal-discount);
    return [
      Number(order.order_number)||String(order.id||"").slice(0,8),
      localStamp(order.created_at,offset),
      order.customer_name,
      order.customer_phone,
      (itemsByOrder.get(order.id)||[]).join("\n"),
      subtotal,
      discount,
      delivery,
      total,
      (lang==="ar"?STATUS_AR:STATUS_EN)[order.status]||order.status,
      (lang==="ar"?PAYMENT_AR:PAYMENT_EN)[order.payment_status||"unpaid"]||order.payment_status||""
    ];
  });

  const file=buildXlsx({sheetName:lang==="ar"?"الطلبات":"Orders",columns,rows:body});
  const stamp=new Date().toISOString().slice(0,10);
  return new Response(file,{headers:{
    "Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition":`attachment; filename="orders-${stamp}.xlsx"`,
    "Cache-Control":"no-store",
    "X-Export-Rows":String(body.length)
  }});
}
