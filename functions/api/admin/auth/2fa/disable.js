import {handleDisable} from "../../../_two-factor.js";
export async function onRequestPost({request,env}){
 return handleDisable({request,env,scope:"admin"});
}
