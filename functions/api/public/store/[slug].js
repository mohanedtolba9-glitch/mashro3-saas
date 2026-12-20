import {json,fail,getPublicStore} from "../../_lib.js";
export async function onRequestGet({env,params}) {
 const store=await getPublicStore(env,params.slug);
 if(!store)return fail("Store not found",404);
 const r=await env.DB.prepare("SELECT id,name,description,price,stock,image_url FROM products WHERE store_id=? AND active=1 AND stock>0 ORDER BY created_at DESC").bind(store.id).all();
 return json({store,products:r.results||[]});
}
