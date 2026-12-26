/* POST /api/admin/archived-accounts/<store id>/restore
 *
 * The admin console's one restore button (customer detail panel and the stopped
 * accounts list) posts here with the store id and no body. This route did not exist,
 * so the console got a 404 from Pages and every restore attempt ended in an error the
 * owner could do nothing about. Restoring is the same operation for an archived, a
 * banned, a suspended or a paused account, so this route resolves the store's owner
 * and hands the request to the one moderation handler that already knows how to do it
 * (functions/api/admin/users/[id].js, action:"restore"), rather than keeping a second
 * copy of that logic in sync.
 */
import {json,fail,requireAdmin} from "../../../_lib.js";
import {onRequestPatch as moderateUser} from "../../users/[id].js";

export async function onRequestPost({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const store=await env.DB.prepare("SELECT id,owner_id,name,slug FROM stores WHERE id=?").bind(params.id).first();
 if(!store)return fail("Store not found",404);
 if(!store.owner_id)return fail("This store has no owner account to restore",409);
 const forwarded=new Request(request.url,{
  method:"PATCH",
  headers:request.headers,
  body:JSON.stringify({action:"restore"})
 });
 const response=await moderateUser({request:forwarded,env,params:{id:String(store.owner_id)}});
 if(!response.ok)return response;
 const result=await response.json().catch(()=>({}));
 return json({...result,store_id:store.id,store_name:store.name,slug:store.slug});
}
