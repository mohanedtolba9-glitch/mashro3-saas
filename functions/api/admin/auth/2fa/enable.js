import {handleEnable} from "../../../_two-factor.js";
export async function onRequestPost({request,env}){
 return handleEnable({request,env,scope:"admin"});
}
