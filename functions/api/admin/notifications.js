import {json,fail,requireAdmin,id} from "../_lib.js";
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
 // SLA alerts are generated automatically whenever the admin app polls notifications.
 try{
  const rule=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='automation_sla_alerts'").first();
  if(rule?.setting_value!=="0"){
   const overdue=await env.DB.prepare(`SELECT t.id,t.subject,t.priority,t.created_at,t.store_id,s.name store_name,
    (SELECT MIN(m.created_at) FROM support_messages m WHERE m.ticket_id=t.id AND m.sender_type='admin') first_reply_at
    FROM support_tickets t JOIN stores s ON s.id=t.store_id WHERE t.status!='resolved' ORDER BY t.created_at ASC LIMIT 200`).all();
   for(const t of overdue.results||[]){
    const created=Date.parse(String(t.created_at).replace(" ","T")+"Z"),reply=t.first_reply_at?Date.parse(String(t.first_reply_at).replace(" ","T")+"Z"):null;
    const elapsed=Math.max(0,Math.floor(((reply||Date.now())-created)/60000)),target=t.priority==="urgent"?30:t.priority==="high"?120:480;
    if(elapsed<=target)continue;
    const eventId=id();
    const inserted=await env.DB.prepare("INSERT OR IGNORE INTO automation_events(id,rule_key,entity_type,entity_id,status,details_json) VALUES(?,'automation_sla_alerts','support_ticket',?,'completed',?)").bind(eventId,t.id,JSON.stringify({subject:t.subject,priority:t.priority,response_minutes:elapsed,sla_minutes:target})).run();
    if(Number(inserted.meta?.changes||0)>0)all.push({id:eventId,created_at:new Date().toISOString(),type:"sla",title:"تجاوز وقت الاستجابة المستهدف",detail:t.subject+" · "+elapsed+" دقيقة / "+target+" دقيقة",store_name:t.store_name});
   }
  }
 }catch(e){console.error("Automatic SLA monitor failed",e?.message||e);}
 all.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 return json({notifications:all.slice(0,100)});
}
