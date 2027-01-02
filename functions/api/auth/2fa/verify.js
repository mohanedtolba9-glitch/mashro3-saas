/* The second step of a sign-in. It carries a challenge and a code and nothing
   else: the account comes from the challenge, never from the request. */
import {handleVerify} from "../../_two-factor.js";
export async function onRequestPost({request,env}){
 return handleVerify({request,env});
}
