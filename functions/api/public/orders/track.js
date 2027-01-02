import {json,fail,body,clean} from "../../_lib.js";
import {normalizeEgyptianMobile} from "../../_phone.js";
import {enforceKeyedLimit,limitReached,requestIp} from "../../_otp.js";

/* Where an order is, for the customer who placed it.
 *
 * Two ways in, and neither needs an account:
 *   GET  /api/public/orders/track?token=<32 hex>   the link handed over at checkout
 *   POST /api/public/orders/track {order_id, phone}  the older form on /track
 *
 * What comes back is the order's own items, total and status. Not the phone, not the
 * address, not another order: the link is the only thing the caller proved they hold,
 * and a token is 128 random bits, so walking from one order to the next is not possible.
 */
const digits=value=>String(value||"").replace(/\D/g,"");

/* The order as the customer may see it. Deliberately a whitelist: a new column on the
 * orders table must not appear here by accident. */
function publicOrder(row){
 return {
  order_number:row.order_number,
  status:row.status,
  total:row.total,
  payment_method:row.payment_method,
  payment_status:row.payment_status,
  created_at:row.created_at,
  updated_at:row.updated_at,
  store_name:row.store_name
 };
}

const SELECT_ORDER="SELECT o.id,o.order_number,o.status,o.total,o.payment_method,o.payment_status,o.created_at,COALESCE(NULLIF(o.updated_at,''),o.created_at) AS updated_at,s.name store_name FROM orders o JOIN stores s ON s.id=o.store_id WHERE ";

async function withItems(env,order){
 const rows=await env.DB.prepare("SELECT product_name,variant_label,quantity,unit_price FROM order_items WHERE order_id=? ORDER BY rowid ASC").bind(order.id).all();
 return json({order:publicOrder(order),items:rows.results||[]});
}

export async function onRequestGet({request,env}){
 const url=new URL(request.url);
 const raw=clean(url.searchParams.get("token"),64).toLowerCase();
 if(!/^[0-9a-f]{32}$/.test(raw))return fail("الرابط غير صحيح أو انتهت صلاحيته.",404);
 const order=await env.DB.prepare(SELECT_ORDER+"o.track_token=?").bind(raw).first();
 if(!order)return fail("الرابط غير صحيح أو انتهت صلاحيته.",404);
 return withItems(env,order);
}

const NOT_FOUND="لم نتمكن من العثور على طلب بهذه البيانات. راجع رقم الطلب والهاتف وحاول مرة أخرى.";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function onRequestPost({request,env}){
 /* The order-number form is a lookup by number plus phone, so it is also the one
    public way to walk a store's orders by guessing numbers. The token form above
    cannot be guessed; this one can, so it is the one that is throttled. */
 const limit=await enforceKeyedLimit(env,{scope:"track_ip",key:"ip:"+requestIp(request),windowMs:10*60*1000,max:40});
 if(!limit.allowed)return fail(limitReached(limit.retry_after_seconds).error,429,"rate_limited");
 const d=await body(request);if(!d)return fail("بيانات الطلب غير صحيحة");
 const raw=clean(d.order_id,80).trim(),phone=digits(d.phone);
 if(!raw||phone.length<8)return fail("اكتب رقم الطلب ورقم الهاتف بشكل صحيح");
 /* The confirmation screen hands the customer "#1", so "#1" and "1" have to work
  here; a pasted order id keeps working too, and a tracking link opens the order with
  no form at all. An order number is only unique inside one store, so the phone picks
  the order out of the candidates instead of the number on its own. */
 const candidates=[];
 if(UUID.test(raw)){
  candidates.push(raw);
 }else{
  const number=raw.replace(/[#\s]/g,"");
  if(!/^\d{1,10}$/.test(number))return fail("رقم الطلب بيتكتب زي ما ظهر لك بعد الطلب، مثال: #1");
  const rows=await env.DB.prepare("SELECT id FROM orders WHERE order_number=? ORDER BY created_at DESC LIMIT 50").bind(Number(number)).all();
  for(const row of rows.results||[])candidates.push(row.id);
 }
 for(const id of candidates){
  /* The stored number is normalised when the order is placed; an older row may hold the
   number as the customer typed it, so both sides are normalised before they are compared. */
  const stored=await env.DB.prepare("SELECT customer_phone FROM orders WHERE id=?").bind(id).first();
  const storedPhone=String(stored?.customer_phone||"");
  const same=digits(storedPhone)===phone||normalizeEgyptianMobile(storedPhone)===normalizeEgyptianMobile(phone);
  if(!same)continue;
  const order=await env.DB.prepare(SELECT_ORDER+"o.id=?").bind(id).first();
  if(order)return withItems(env,order);
 }
 return fail(NOT_FOUND,404);
}
