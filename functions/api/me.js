import {json} from "./_lib.js";
import {userFrom} from "./_lib.js";
export async function onRequestGet({request,env}){return json({user:await userFrom(request,env)})}
