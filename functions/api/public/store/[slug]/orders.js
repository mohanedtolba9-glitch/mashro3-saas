import {json,fail,body,clean,id,telegram} from "../../../_lib.js";
const phoneOK=v=>/^\+?[0-9\s()-]{8,20}$/.test(v);
export async function onRequestPost({request,env,params}) {
 const d=await body(request); if(!d)return fail("بيانات الطلب غير صحيحة");
 const store=await env.DB.prepare("SELECT * FROM stores WHERE slug=? AND status='active'").bind(params.slug).first();
 if(!store)return fail("المتجر غير متاح",404);
 const customer=clean(d.customer_name,100),phone=clean(d.customer_phone,24),phoneAlt=clean(d.customer_phone_alt,24),address=clean(d.customer_address,500),gov=clean(d.governorate,80),district=clean(d.district,100),note=clean(d.note,500),payment=String(d.payment_method||"cod");
 if(customer.length<2||!phoneOK(phone)|| (phoneAlt&&!phoneOK(phoneAlt)) || address.length<5 || !gov || !district)return fail("راجع الاسم ورقم الهاتف والمحافظة والمنطقة والعنوان");
 if(!["cod","whatsapp"].includes(payment))return fail("طريقة الدفع غير متاحة");
 const raw=Array.isArray(d.items)?d.items:[{product_id:d.product_id,quantity:d.quantity||1}];
 if(!raw.length||raw.length>30)return fail("السلة فارغة أو تحتوي منتجات كثيرة");
 const merged=new Map();
 for(const item of raw){const pid=clean(item.product_id,80),qty=Number(item.quantity);if(!pid||!Number.isSafeInteger(qty)||qty<1||qty>50)return fail("كمية المنتج غير صحيحة");merged.set(pid,(merged.get(pid)||0)+qty)}
 const lines=[];let subtotal=0;
 for(const [pid,qty] of merged){
  const p=await env.DB.prepare("SELECT id,name,price,stock FROM products WHERE id=? AND store_id=? AND active=1").bind(pid,store.id).first();
  if(!p)return fail("أحد المنتجات لم يعد متاحًا",409);
  if(p.stock<qty)return fail("الكمية المطلوبة غير متوفرة للمنتج: "+p.name,409);
  lines.push({...p,quantity:qty});subtotal+=p.price*qty;
 }
 const deliveryFee=Math.max(0,Number(store.delivery_fee)||0),total=subtotal+deliveryFee,orderId=id();
 const lat=Number.isFinite(Number(d.latitude))?Number(d.latitude):null,lon=Number.isFinite(Number(d.longitude))?Number(d.longitude):null;
 const results=await env.DB.batch(lines.map(p=>env.DB.prepare("UPDATE products SET stock=stock-? WHERE id=? AND store_id=? AND stock>=?").bind(p.quantity,p.id,store.id,p.quantity)));
 if(results.some(r=>!r.meta?.changes)){for(const p of lines)await env.DB.prepare("UPDATE products SET stock=stock+? WHERE id=? AND store_id=?").bind(p.quantity,p.id,store.id).run();return fail("المخزون اتغير أثناء الطلب. حدّث الصفحة وحاول تاني.",409)}
 try{
  await env.DB.prepare("INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,note,total,status,customer_phone_alt,governorate,district,latitude,longitude,payment_method,payment_status) VALUES(?,?,?,?,?,?,?,'new',?,?,?,?,?,?,?)")
   .bind(orderId,store.id,customer,phone,address,note,total,phoneAlt,gov,district,lat,lon,payment,payment==="cod"?"unpaid":"awaiting_transfer").run();
  await env.DB.batch(lines.map(p=>env.DB.prepare("INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES(?,?,?,?,?,?)").bind(id(),orderId,p.id,p.name,p.price,p.quantity)));
 }catch(e){for(const p of lines)await env.DB.prepare("UPDATE products SET stock=stock+? WHERE id=? AND store_id=?").bind(p.quantity,p.id,store.id).run();return fail("تعذر حفظ الطلب، حاول مرة أخرى",500)}
 const itemText=lines.map(p=>"• "+p.name+" × "+p.quantity+" = "+(p.price*p.quantity)+" ج").join("\n");
 const location=lat!==null&&lon!==null?"\nالموقع: https://maps.google.com/?q="+lat+","+lon:"";
 const msg=["🛍️ طلب جديد #"+orderId.slice(0,8),"المتجر: "+store.name,"العميل: "+customer,"الهاتف: "+phone+(phoneAlt?" / "+phoneAlt:""),"العنوان: "+gov+" - "+district+" - "+address+location,"",itemText,"","المنتجات: "+subtotal+" ج","التوصيل: "+deliveryFee+" ج","الإجمالي: "+total+" ج","الدفع: "+(payment==="cod"?"عند الاستلام":"تحويل عبر واتساب"),"ملاحظات: "+(note||"لا يوجد")].join("\n");
 await telegram(env,msg);
 const wa=String(store.whatsapp_phone||store.phone||"").replace(/\D/g,"");
 return json({ok:true,order_id:orderId,total,whatsapp_url:payment==="whatsapp"&&wa?"https://wa.me/"+wa+"?text="+encodeURIComponent("مرحبًا، أنا صاحب الطلب رقم "+orderId+" بإجمالي "+total+" جنيه. أريد تأكيد طريقة التحويل."):null,payment_instructions:store.payment_instructions||""},201);
}
