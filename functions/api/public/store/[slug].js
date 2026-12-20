import {json,fail} from "../../_lib.js";
export async function onRequestGet({env,params}) {
 const store=await env.DB.prepare("SELECT id,name,slug,description,phone,whatsapp_phone,delivery_fee,payment_instructions FROM stores WHERE slug=? AND status='active'").bind(params.slug).first();
 if(!store)return fail("Store not found",404);
 const r=await env.DB.prepare("SELECT id,name,description,price,stock,image_url FROM products WHERE store_id=? AND active=1 AND stock>0 ORDER BY created_at DESC").bind(store.id).all();
 return json({store,products:r.results||[]});
}
