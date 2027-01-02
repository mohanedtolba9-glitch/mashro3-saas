import {handleSetup} from "../../../_two-factor.js";
export async function onRequestPost({request,env}){
 return handleSetup({request,env,scope:"admin"});
}
