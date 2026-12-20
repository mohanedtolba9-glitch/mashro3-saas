import {json,fail,supportAgentFrom} from "../../../_lib.js";
export async function onRequestGet({request,env}){
 const agent=await supportAgentFrom(request,env);if(!agent)return fail("Support staff sign-in required",401);
 return json({user:{name:agent.name,email:agent.email,role:"support"}});
}
