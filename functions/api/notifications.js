import {json,fail,body,clean,userFrom,getStore} from "./_lib.js";
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const rows=await env.DB.prepare("SELECT id,kind,title,message,entity_id,read_at,created_at FROM customer_notifications WHERE user_id=? AND store_id=? ORDER BY created_at DESC LIMIT 100").bind(user.id,store.id).all();
 const notifications=rows.results||[];
 return json({notifications,unread_count:notifications.filter(x=>!x.read_at).length});
}
export async function onRequestPatch({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const d=await body(request);if(!d)return fail("Invalid request");
 if(d.all===true){
  await env.DB.prepare("UPDATE customer_notifications SET read_at=CURRENT_TIMESTAMP WHERE user_id=? AND store_id=? AND read_at IS NULL").bind(user.id,store.id).run();
  return json({ok:true,marked_all:true});
 }
 const id=clean(d.id,80);if(!id)return fail("Notification id is required");
 const result=await env.DB.prepare("UPDATE customer_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND store_id=? AND read_at IS NULL").bind(id,user.id,store.id).run();
 if(!result.meta?.changes)return fail("Notification not found or already read",404);
 return json({ok:true});
}
