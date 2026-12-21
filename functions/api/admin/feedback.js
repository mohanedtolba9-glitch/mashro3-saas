import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT f.id,f.rating,f.message,f.created_at,s.name store_name,u.name owner_name,u.email owner_email FROM customer_feedback f JOIN stores s ON s.id=f.store_id JOIN users u ON u.id=f.owner_id ORDER BY f.created_at DESC LIMIT 300").all();
 const summary=await env.DB.prepare("SELECT COUNT(*) total,ROUND(AVG(rating),2) average_rating FROM customer_feedback").first();
 return json({feedback:rows.results||[],summary:summary||{total:0,average_rating:null}});
}
