import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const queries=[
  ["payment","SELECT i.id,i.created_at,'payment' type,'طلب دفع باقة' title,CAST(i.amount_egp AS TEXT)||' جنيه · '||i.requested_plan detail,s.name store_name FROM plan_payment_intents i JOIN stores s ON s.id=i.store_id"],
  ["renewal","SELECT r.id,r.created_at,'renewal' type,'طلب تجديد اشتراك' title,CAST(r.amount_egp AS TEXT)||' جنيه · '||r.status detail,s.name store_name FROM renewal_requests r JOIN stores s ON s.id=r.store_id"],
  ["plan","SELECT r.id,r.created_at,'plan' type,'طلب تغيير باقة' title,r.current_plan||' → '||r.requested_plan detail,s.name store_name FROM plan_change_requests r JOIN stores s ON s.id=r.store_id"],
  ["order","SELECT o.id,o.created_at,'order' type,'طلب متجر جديد' title,COALESCE(o.status,'') detail,s.name store_name FROM orders o JOIN stores s ON s.id=o.store_id"],
  ["support","SELECT t.id,t.created_at,'support' type,'تذكرة دعم جديدة' title,t.subject detail,s.name store_name FROM support_tickets t JOIN stores s ON s.id=t.store_id"],
  ["signup","SELECT s.id,s.created_at,'signup' type,'عميل جديد' title,u.name||' · '||u.email detail,s.name store_name FROM stores s JOIN users u ON u.id=s.owner_id"],
  ["login","SELECT id,created_at,'login' type,'تسجيل دخول للإدارة' title,email||' · '||device_name detail,'الإدارة' store_name FROM admin_login_events"]
 ];
 const all=[];
 for(const [kind,sql] of queries){try{const r=await env.DB.prepare(sql+" ORDER BY created_at DESC LIMIT 30").all();all.push(...(r.results||[]));}catch(e){console.error("Admin notification source failed",kind,e);}}
 all.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 return json({notifications:all.slice(0,100)});
}
