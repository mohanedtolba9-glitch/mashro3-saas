import {json,fail,requireAdmin} from "../../../_lib.js";

export async function onRequestGet({request,env,params}){
 const actor=await requireAdmin(request,env);
 if(!actor)return fail("Administrator sign-in required",401);
 const user=await env.DB.prepare("SELECT id,name,email,created_at FROM users WHERE id=?").bind(params.id).first();
 if(!user)return fail("Customer not found",404);
 const store=await env.DB.prepare("SELECT id,name,slug,created_at,plan,status FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
 if(!store)return json({customer:user,store:null,events:[{type:"account",title:"Account created",detail:"Customer account registered",created_at:user.created_at}]});
 const [orders,tickets,invoices,feedback,notifications]=await Promise.all([
  env.DB.prepare("SELECT id,created_at,status,total,payment_status FROM orders WHERE store_id=? ORDER BY created_at DESC LIMIT 40").bind(store.id).all(),
  env.DB.prepare("SELECT id,subject,created_at,updated_at,status,priority FROM support_tickets WHERE store_id=? ORDER BY updated_at DESC LIMIT 40").bind(store.id).all(),
  env.DB.prepare("SELECT id,amount_egp,description,status,reference_id,created_at FROM subscription_invoices WHERE store_id=? AND owner_id=? ORDER BY created_at DESC LIMIT 40").bind(store.id,user.id).all(),
  env.DB.prepare("SELECT id,rating,message,created_at FROM customer_feedback WHERE store_id=? AND owner_id=? ORDER BY created_at DESC LIMIT 30").bind(store.id,user.id).all(),
  env.DB.prepare("SELECT id,kind,title,message,created_at FROM customer_notifications WHERE store_id=? AND user_id=? ORDER BY created_at DESC LIMIT 40").bind(store.id,user.id).all()
 ]);
 const events=[
  {type:"account",title:"Account created",detail:"Customer account registered",created_at:user.created_at},
  ...(orders.results||[]).map(x=>({type:"order",title:"Order "+x.id,detail:[x.status,x.payment_status,x.total==null?"":String(x.total)+" EGP"].filter(Boolean).join(" · "),status:x.status,created_at:x.created_at})),
  ...(tickets.results||[]).map(x=>({type:"support",title:x.subject,detail:"Support · "+x.status+" · "+x.priority,status:x.status,created_at:x.updated_at||x.created_at})),
  ...(invoices.results||[]).map(x=>({type:"invoice",title:x.description||"Subscription invoice",detail:String(x.amount_egp||0)+" EGP · "+x.status,reference_id:x.reference_id,status:x.status,created_at:x.created_at})),
  ...(feedback.results||[]).map(x=>({type:"feedback",title:"Customer service feedback",detail:String(x.rating)+"/5 · "+x.message,created_at:x.created_at})),
  ...(notifications.results||[]).map(x=>({type:"notification",title:x.title,detail:x.message,created_at:x.created_at}))
 ].filter(x=>x.created_at).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,150);
 return json({customer:user,store,events});
}
