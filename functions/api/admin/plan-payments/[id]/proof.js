/* GET /api/admin/plan-payments/<intent id>/proof — the transfer screenshot the
 * merchant uploaded, served to a signed-in administrator only.
 */
import {fail,requireAdmin} from "../../../_lib.js";
import {proofBytes} from "../../../_plan-payments.js";

export async function onRequestGet({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const proof=await env.DB.prepare("SELECT mime_type,image_base64 FROM plan_payment_proofs WHERE intent_id=? ORDER BY created_at DESC LIMIT 1").bind(params.id).first();
 if(!proof)return fail("No transfer screenshot was uploaded for this payment",404);
 const bytes=proofBytes(proof);
 if(!bytes)return fail("The stored screenshot could not be read",500);
 return new Response(bytes,{
  status:200,
  headers:{
   "Content-Type":proof.mime_type||"image/jpeg",
   "Content-Length":String(bytes.length),
   "Cache-Control":"no-store, private",
   "Content-Disposition":'inline; filename="transfer-proof.jpg"',
   "X-Content-Type-Options":"nosniff"
  }
 });
}
