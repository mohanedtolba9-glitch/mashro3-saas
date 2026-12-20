import {json,fail,getPublicStore} from "../../_lib.js";
export async function onRequestGet({env,params}) {
 const store=await getPublicStore(env,params.slug);
 if(!store)return fail("Store not found",404);
 const r=await env.DB.prepare("SELECT id,name,description,price,stock,image_url FROM products WHERE store_id=? AND active=1 AND stock>0 ORDER BY created_at DESC").bind(store.id).all();
 const publicStore={id:store.id,name:store.name,slug:store.slug,description:store.description,phone:store.phone,whatsapp_phone:store.whatsapp_phone,delivery_fee:store.delivery_fee,payment_instructions:store.payment_instructions,theme_id:store.theme_id||'classic-white'};
 return json({store:publicStore,products:r.results||[]});
}
