import {json,fail,body,clean,id,userFrom,getStore,planRefused} from "./_lib.js";
import {storeAllows} from "./_plan-catalog.js";
function campaignUrl(request,store,value){
 const raw=clean(value,500)||("/s/"+store.slug);
 try{const u=new URL(raw,new URL(request.url).origin);if(!["https:","http:"].includes(u.protocol))return null;if(u.origin!==new URL(request.url).origin)return null;return u.toString()}catch{return null}
}
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!storeAllows(store,"campaigns"))return planRefused(store,"campaigns","الحملات وروابط التسويق متاحة في باقة نمو أو أعلى.");
 const rows=await env.DB.prepare("SELECT id,title,channel,message,target_url,status,created_at,updated_at FROM marketing_campaigns WHERE store_id=? ORDER BY updated_at DESC LIMIT 100").bind(store.id).all();
 return json({campaigns:rows.results||[]});
}
export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!storeAllows(store,"campaigns"))return planRefused(store,"campaigns","الحملات وروابط التسويق متاحة في باقة نمو أو أعلى.");
 const d=await body(request);if(!d)return fail("Invalid campaign");
 const title=clean(d.title,100),message=clean(d.message,1200),channel=String(d.channel||"whatsapp");
 const target=campaignUrl(request,store,d.target_url);
 if(title.length<3||message.length<8)return fail("اكتب اسم الحملة ورسالة واضحة");
 if(!["whatsapp","social","copy"].includes(channel))return fail("قناة الحملة غير صالحة");
 if(!target)return fail("رابط الحملة يجب أن يكون رابطًا داخليًا للمتجر");
 const campaignId=id();
 await env.DB.prepare("INSERT INTO marketing_campaigns(id,store_id,title,channel,message,target_url) VALUES(?,?,?,?,?,?)").bind(campaignId,store.id,title,channel,message,target).run();
 return json({ok:true,id:campaignId},201);
}
export async function onRequestPatch({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!storeAllows(store,"campaigns"))return planRefused(store,"campaigns","الحملات وروابط التسويق متاحة في باقة نمو أو أعلى.");
 const d=await body(request);if(!d)return fail("Invalid campaign update");
 const status=String(d.status||""),campaignId=clean(d.id,80);
 if(!campaignId||!["draft","active","archived"].includes(status))return fail("حالة الحملة غير صالحة");
 const r=await env.DB.prepare("UPDATE marketing_campaigns SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND store_id=?").bind(status,campaignId,store.id).run();
 if(!r.meta?.changes)return fail("Campaign not found",404);
 return json({ok:true});
}
