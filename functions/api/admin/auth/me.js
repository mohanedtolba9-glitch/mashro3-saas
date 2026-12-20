import {json,fail,requireAdmin} from "../../_lib.js";
export async function onRequestGet({request,env}){const admin=await requireAdmin(request,env);if(!admin)return fail("Administrator sign-in required",401);return json({user:{email:admin.email}})}
