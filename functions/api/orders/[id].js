import {json,fail,body,userFrom,getStore,notifyCustomer} from "../_lib.js";
const allowedStatus=["new","confirmed","preparing","shipped","completed","cancelled"];
const allowedPayment=["unpaid","awaiting_transfer","paid","refunded"];
export async function onRequestPatch({request,env,params}){
 const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);
 const activeStore=await getStore(env,u.id);
 // A suspended or paused store still has orders to fulfil. The owner keeps the right to
 // update the status of orders that already exist; only the storefront is closed.
 const s=activeStore||await env.DB.prepare("SELECT * FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(u.id).first();
 const d=await body(request);if(!s||!d)return fail("Invalid request");
 const status=d.status===undefined?null:String(d.status),payment=d.payment_status===undefined?null:String(d.payment_status);
 if((status===null&&payment===null)||(status!==null&&!allowedStatus.includes(status))||(payment!==null&&!allowedPayment.includes(payment)))return fail("Invalid order or payment status");
 const previous=await env.DB.prepare("SELECT id,status,payment_status FROM orders WHERE id=? AND store_id=?").bind(params.id,s.id).first();
 if(!previous)return fail("Order not found",404);
 // Cancelling released the reserved stock. Moving a cancelled order back to an open status would sell
 // that stock a second time, so the transition out of cancelled is refused. Payment changes stay allowed.
 if(previous.status==="cancelled"&&status!==null&&status!=="cancelled")return fail("الطلب ملغي ومش ممكن يترجع لحالة تانية. لو العميل عايز يطلب تاني اعمل طلب جديد.",409);
 let r;
 const stockRestored=[],stockRestoredInactive=[],stockUnrestored=[];
 if(status==="cancelled"&&previous.status!=="cancelled"){
  // The conditional transition makes stock restoration idempotent under repeated/concurrent cancellation requests.
  r=await env.DB.prepare("UPDATE orders SET status='cancelled',payment_status=COALESCE(?,payment_status),updated_at=CURRENT_TIMESTAMP WHERE id=? AND store_id=? AND status<>'cancelled'").bind(payment,params.id,s.id).run();
  if(Number(r.meta?.changes||0)===1){
   const items=await env.DB.prepare("SELECT product_id,quantity,variant_id FROM order_items WHERE order_id=?").bind(params.id).all();
   for(const item of items.results||[]){
    const quantity=Number(item.quantity)||0;
    if(!item.product_id||quantity<=0)continue;
    /* A line sold by combination took its stock from that combination, not from
       the product row, so that is where the cancellation puts it back. */
    if(item.variant_id){
     const back=await env.DB.prepare("UPDATE product_variants SET stock=stock+?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND product_id=?").bind(quantity,item.variant_id,item.product_id).run();
     if(Number(back.meta?.changes||0)===0)stockUnrestored.push({product_id:item.product_id,variant_id:item.variant_id,quantity});
     else stockRestored.push({product_id:item.product_id,variant_id:item.variant_id,quantity});
     continue;
    }
    // The reserved quantity is put back even when the product was soft-deleted after the order: the row
    // still exists (active=0) so the merchant gets the real stock back if they restore the product.
    // Every line is reported instead of being dropped without a trace.
    const restored=await env.DB.prepare("UPDATE products SET stock=stock+? WHERE id=? AND store_id=?").bind(quantity,item.product_id,s.id).run();
    if(Number(restored.meta?.changes||0)===0){stockUnrestored.push({product_id:item.product_id,quantity});continue}
    let active=1;
    try{const product=await env.DB.prepare("SELECT active FROM products WHERE id=? AND store_id=?").bind(item.product_id,s.id).first();if(product&&product.active!==null&&product.active!==undefined)active=Number(product.active)}catch{}
    if(active===0)stockRestoredInactive.push({product_id:item.product_id,quantity});else stockRestored.push({product_id:item.product_id,quantity});
   }
  }
 }else{
  r=await env.DB.prepare("UPDATE orders SET status=COALESCE(?,status),payment_status=COALESCE(?,payment_status),updated_at=CURRENT_TIMESTAMP WHERE id=? AND store_id=?").bind(status,payment,params.id,s.id).run();
 }
 if(!r.meta?.changes&&previous.status!=="cancelled")return fail("Order not found",404);
 if(status!==null&&status!==previous.status){
  const labels={new:"جديد",confirmed:"تم تأكيد طلبك",preparing:"طلبك قيد التجهيز",shipped:"طلبك خرج للشحن",completed:"تم إكمال طلبك",cancelled:"تم إلغاء طلبك"};
  await notifyCustomer(env,u.id,s.id,"order_status","تحديث حالة الطلب",labels[status]||status,params.id);
 }
 let loyaltyAwarded=0;
 if((status==="completed"&&previous.status!=="completed")||(payment==="paid"&&previous.payment_status!=="paid")){
  const order=await env.DB.prepare("SELECT customer_name,customer_phone,total,loyalty_consent,payment_status FROM orders WHERE id=? AND store_id=?").bind(params.id,s.id).first();
  if(order?.loyalty_consent===1&&order.payment_status==="paid"){
   const phone=String(order.customer_phone||"").replace(/[^0-9+]/g,"");
   const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(phone));
   const phoneHash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
   const points=Math.floor(Number(order.total||0)/10);
   if(phoneHash&&points>0){
    await env.DB.prepare("INSERT INTO storefront_loyalty_accounts(id,store_id,customer_phone_hash,customer_name) VALUES(?,?,?,?) ON CONFLICT(store_id,customer_phone_hash) DO UPDATE SET customer_name=excluded.customer_name,updated_at=CURRENT_TIMESTAMP").bind(crypto.randomUUID(),s.id,phoneHash,String(order.customer_name||"").slice(0,100)).run();
    const account=await env.DB.prepare("SELECT id FROM storefront_loyalty_accounts WHERE store_id=? AND customer_phone_hash=?").bind(s.id,phoneHash).first();
    if(account){
     const ledger=await env.DB.prepare("INSERT OR IGNORE INTO storefront_loyalty_ledger(id,account_id,store_id,points_delta,reason,order_id) VALUES(?,?,?,?,'completed_order',?)").bind(crypto.randomUUID(),account.id,s.id,points,params.id).run();
     if(Number(ledger.meta?.changes||0)>0){await env.DB.prepare("UPDATE storefront_loyalty_accounts SET points_balance=points_balance+?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(points,account.id).run();loyaltyAwarded=points;}
    }
   }
  }
 }
 if(payment!==null&&payment!==previous.payment_status){
  const labels={unpaid:"غير مدفوع",awaiting_transfer:"بانتظار مراجعة التحويل",paid:"تم تأكيد الدفع",refunded:"تم تسجيل الاسترداد (بدون تحويل مبلغ)"};
  await notifyCustomer(env,u.id,s.id,"payment_status","تحديث حالة الدفع",labels[payment]||payment,params.id);
 }
 return json({ok:true,loyalty_points_awarded:loyaltyAwarded,stock_restored:stockRestored,stock_restored_inactive_products:stockRestoredInactive,stock_unrestored:stockUnrestored});
}
