import {json,fail,body,clean,requireAdmin,auditAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const rows=await env.DB.prepare("SELECT s.id store_id,s.name store_name,u.email owner_email,COALESCE(p.voice_enabled,0) voice_enabled,COALESCE(p.video_enabled,0) video_enabled FROM stores s JOIN users u ON u.id=s.owner_id LEFT JOIN store_call_permissions p ON p.store_id=s.id ORDER BY s.created_at DESC").all();
 return json({customers:rows.results||[]});
}
export async function onRequestPatch({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("الطلب غير صالح.");
 const storeId=clean(d.store_id,80),voice=d.voice_enabled===true,video=d.video_enabled===true;
 if(!storeId)return fail("لازم تحدد متجر العميل.");
 const store=await env.DB.prepare("SELECT id,name FROM stores WHERE id=?").bind(storeId).first();if(!store)return fail("العميل غير موجود.",404);
 const settings=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('voice_calls_enabled','video_calls_enabled')").all();
 const global=Object.fromEntries((settings.results||[]).map(x=>[x.setting_key,x.setting_value]));
 if(voice&&global.voice_calls_enabled!=="1")return fail("المكالمات الصوتية متقفلة على مستوى المنصة.",409);
 if(video&&global.video_calls_enabled!=="1")return fail("مكالمات الفيديو متقفلة على مستوى المنصة.",409);
 await env.DB.prepare("INSERT INTO store_call_permissions(store_id,voice_enabled,video_enabled) VALUES(?,?,?) ON CONFLICT(store_id) DO UPDATE SET voice_enabled=excluded.voice_enabled,video_enabled=excluded.video_enabled,updated_at=CURRENT_TIMESTAMP").bind(storeId,voice?1:0,video?1:0).run();
 await auditAdmin(env,actor,"call_permissions_updated","store",storeId,{voice_enabled:voice,video_enabled:video});
 return json({ok:true,store_id:storeId,voice_enabled:voice,video_enabled:video});
}
