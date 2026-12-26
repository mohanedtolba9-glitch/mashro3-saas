import {json,fail,body,clean,id,userFrom,getStore,planRefused} from "./_lib.js";
import {storeAllows} from "./_plan-catalog.js";
const makeCode=()=>crypto.randomUUID().replace(/-/g,"").slice(0,12).toUpperCase();
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!storeAllows(store,"campaigns"))return planRefused(store,"campaigns","الحملات وروابط التسويق متاحة في باقة نمو أو أعلى.");
 const rows=await env.DB.prepare("SELECT l.id,l.code,l.title,l.source,l.medium,l.campaign,l.destination_path,l.is_active,l.created_at,COUNT(e.id) visits,SUM(CASE WHEN e.event_type='signup' THEN 1 ELSE 0 END) signups,SUM(CASE WHEN e.event_type='order_completed' THEN 1 ELSE 0 END) orders FROM marketing_links l LEFT JOIN marketing_events e ON e.link_id=l.id WHERE l.store_id=? GROUP BY l.id ORDER BY l.created_at DESC LIMIT 100").bind(store.id).all();
 return json({links:rows.results||[],store_slug:store.slug});
}
export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!storeAllows(store,"campaigns"))return planRefused(store,"campaigns","الحملات وروابط التسويق متاحة في باقة نمو أو أعلى.");
 const d=await body(request);if(!d)return fail("Invalid link");
 const title=clean(d.title,100),source=clean(d.source,60)||"social",medium=clean(d.medium,40)||"referral",campaign=clean(d.campaign,80);
 if(title.length<2)return fail("اكتب اسمًا واضحًا للرابط");
 const destination="/s/"+store.slug;
 let code=makeCode();
 for(let i=0;i<3;i++){try{await env.DB.prepare("INSERT INTO marketing_links(id,store_id,code,title,source,medium,campaign,destination_path) VALUES(?,?,?,?,?,?,?,?)").bind(id(),store.id,code,title,source,medium,campaign,destination).run();return json({ok:true,code,url:new URL(destination+"?ref="+code,new URL(request.url).origin).toString()},201)}catch(e){if(i===2)throw e;code=makeCode()}}
 return fail("تعذر إنشاء الرابط",500);
}
export async function onRequestPatch({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!storeAllows(store,"campaigns"))return planRefused(store,"campaigns","الحملات وروابط التسويق متاحة في باقة نمو أو أعلى.");
 const d=await body(request);if(!d?.id||typeof d.is_active!=="boolean")return fail("Invalid link update");
 const r=await env.DB.prepare("UPDATE marketing_links SET is_active=? WHERE id=? AND store_id=?").bind(d.is_active?1:0,clean(d.id,80),store.id).run();
 if(!r.meta?.changes)return fail("Link not found",404);
 return json({ok:true});
}
