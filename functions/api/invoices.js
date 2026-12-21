import {json,fail,userFrom} from "./_lib.js";
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await env.DB.prepare("SELECT id FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
 if(!store)return fail("Store not found",404);
 const rows=await env.DB.prepare("SELECT id,amount_egp,description,status,reference_id,created_at FROM subscription_invoices WHERE store_id=? AND owner_id=? ORDER BY created_at DESC LIMIT 100").bind(store.id,user.id).all();
 return json({invoices:rows.results||[]});
}
