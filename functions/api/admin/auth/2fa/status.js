import {handleStatus} from "../../../_two-factor.js";
export async function onRequestGet({request,env}){
 return handleStatus({request,env,scope:"admin"});
}
