import {json,fail,body,clean,id,requireAdmin,auditAdmin} from "../_lib.js";
const segments={
 all_active:{label:"المتاجر النشطة",where:"s.status='active'"},
 suspended:{label:"المتاجر الموقوفة",where:"s.status='suspended'"},
 new_30d:{label:"المتاجر الجديدة آخر 30 يومًا",where:"s.created_at>=datetime('now','-30 days')"},
 inactive_30d:{label:"متاجر بلا طلبات آخر 30 يومًا",where:"NOT EXISTS(SELECT 1 FROM orders o WHERE o.store_id=s.id AND o.created_at>=datetime('now','-30 days'))"},
 support_open:{label:"متاجر لديها تذاكر دعم مفتوحة",where:"EXISTS(SELECT 1 FROM support_tickets t WHERE t.store_id=s.id AND t.status!='resolved')"}
};
async function getSegment(env,key){
 const cfg=segments[key];if(!cfg)return [];
 const r=await env.DB.prepare("SELECT s.id store_id,s.name store_name,s.status,s.plan,u.id owner_id,u.email owner_email FROM stores s JOIN users u ON u.id=s.owner_id WHERE NOT EXISTS (SELECT 1 FROM customer_account_archive_state archived WHERE archived.user_id=u.id) AND ("+cfg.where+") ORDER BY s.created_at DESC LIMIT 500").all();
 return r.results||[];
}
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const counts={};
 for(const [key,cfg] of Object.entries(segments)){const rows=await getSegment(env,key);counts[key]={label:cfg.label,count:rows.length};}
 const key=new URL(request.url).searchParams.get("segment");
 return json({segments:counts,stores:key&&segments[key]?await getSegment(env,key):[]});
}
export async function onRequestPost({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const key=clean(d.segment,40),title=clean(d.title,100),message=clean(d.message,1000);
 if(!segments[key]||title.length<3||message.length<3)return fail("اختر شريحة واكتب عنوانًا ورسالة واضحة");
 const stores=await getSegment(env,key);if(!stores.length)return fail("لا يوجد عملاء في هذه الشريحة",404);
 const statements=stores.map(s=>env.DB.prepare("INSERT INTO customer_notifications(id,user_id,store_id,kind,title,message) VALUES(?,?,?,'platform_broadcast',?,?)").bind(id(),s.owner_id,s.store_id,title,message));
 for(let i=0;i<statements.length;i+=80)await env.DB.batch(statements.slice(i,i+80));
 await auditAdmin(env,actor,"segment_broadcast","store_segment",key,{count:stores.length,title});
 return json({ok:true,sent:stores.length,segment:key});
}
