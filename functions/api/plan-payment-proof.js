/* POST /api/plan-payment-proof — the merchant uploads the transfer screenshot.
 *
 * The body is JSON: {intent_id, method, reported_amount_egp, note, image:{mime,data}}
 * where `data` is base64 (a data: URL prefix is accepted and stripped). The
 * browser compresses the screenshot first; the API still enforces its own type
 * and size limits, checks the file's magic bytes, and stores the image against
 * the intent in plan_payment_proofs (D1 is this app's only storage).
 *
 * The intent moves to `awaiting_review` and the owner gets the screenshot with
 * the approve/reject buttons. The amount the merchant declares is recorded and
 * compared with the server-priced amount: a mismatch is reported to the owner
 * instead of silently rejecting a payment that already moved.
 */
import {json,fail,body,clean,id,userFrom} from "./_lib.js";
import {readPaymentMethods,notifyAdminsPaymentSubmitted,paymentSchemaReady,STAGE,MAX_PROOF_BYTES,MAX_PROOF_BASE64,PROOF_MIME_TYPES,REVIEW_TTL_MS} from "./_plan-payments.js";

function stripDataUrl(value){
 const text=String(value||"").trim();
 const match=/^data:([a-z0-9/+.-]+);base64,(.*)$/i.exec(text);
 if(match)return {mime:match[1].toLowerCase(),data:match[2]};
 return {mime:"",data:text};
}

function base64Bytes(base64){
 try{return Uint8Array.from(atob(base64),ch=>ch.charCodeAt(0));}catch{return null;}
}

/* The declared MIME type must match what the bytes actually are. */
function looksLikeImage(bytes,mime){
 if(!bytes||bytes.length<12)return false;
 if(mime==="image/png")return bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47;
 if(mime==="image/jpeg")return bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
 if(mime==="image/webp")return bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50;
 return false;
}

export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 if(!await paymentSchemaReady(env))return fail("الدفع داخل BAYNZO لسه بيتجهّز على السيرفر. جرّب تاني بعد شوية أو كلم الدعم.",503);
 const d=await body(request);if(!d)return fail("Invalid request");
 const intentId=clean(d.intent_id,64);
 if(!/^[a-f0-9-]{36}$/i.test(intentId))return fail("Payment reference is not valid",400);
 const intent=await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE id=? AND owner_id=?").bind(intentId,user.id).first();
 if(!intent)return fail("Payment intent not found",404);
 const store=await env.DB.prepare("SELECT id,name FROM stores WHERE id=?").bind(intent.store_id).first();
 if(!store)return fail("Store not found",404);
 if(intent.stage===STAGE.APPROVED)return fail("الدفعة دي تم اعتمادها بالفعل والباقة اتفعلت.",409);
 if(intent.stage===STAGE.REJECTED)return fail("الدفعة دي مرفوضة. ابدأ دفعة جديدة من صفحة الباقات.",409);
 if(intent.stage===STAGE.EXPIRED)return fail("انتهت صلاحية عملية الدفع دي. ابدأ دفعة جديدة من صفحة الباقات.",409);

 const methods=await readPaymentMethods(env);
 const method=clean(d.method,20);
 if(!methods.some(entry=>entry.id===method))return fail("Choose one of the available payment methods",400);

 const image=d.image||{};
 const parsed=stripDataUrl(image.data);
 const mime=String(image.mime||parsed.mime||"").toLowerCase();
 if(!PROOF_MIME_TYPES.includes(mime))return fail("ارفع صورة التحويل بصيغة JPG أو PNG أو WEBP",400);
 if(!parsed.data)return fail("ارفع صورة التحويل أولًا",400);
 if(parsed.data.length>MAX_PROOF_BASE64)return fail("الصورة كبيرة. جرّب صورة أصغر أو اضغطها تاني.",413);
 const bytes=base64Bytes(parsed.data);
 if(!bytes||!bytes.length)return fail("تعذر قراءة الصورة. جرّب ترفعها تاني.",400);
 if(bytes.length>MAX_PROOF_BYTES)return fail("الصورة كبيرة. جرّب صورة أصغر أو اضغطها تاني.",413);
 if(!looksLikeImage(bytes,mime))return fail("الملف ده مش صورة صالحة. ارفع سكرين شوت التحويل.",400);

 const reportedRaw=d.reported_amount_egp;
 const reported=reportedRaw===null||reportedRaw===undefined||reportedRaw===""?null:Number(reportedRaw);
 if(reported!==null&&(!Number.isSafeInteger(reported)||reported<=0||reported>100000000))return fail("اكتب المبلغ اللي حوّلته بالأرقام",400);
 const note=clean(d.note,300);
 const proofId=id(),now=Date.now();

 await env.DB.batch([
  env.DB.prepare("INSERT INTO plan_payment_proofs(id,intent_id,store_id,owner_id,method,mime_type,byte_size,image_base64,reported_amount_egp,merchant_note) VALUES(?,?,?,?,?,?,?,?,?,?)")
   .bind(proofId,intent.id,intent.store_id,intent.owner_id,method,mime,bytes.length,parsed.data,reported,note),
  env.DB.prepare("UPDATE plan_payment_intents SET stage='awaiting_review',payment_method=?,reported_amount_egp=?,proof_id=?,submitted_at=?,expires_at=? WHERE id=? AND stage IN ('created','awaiting_review')")
   .bind(method,reported,proofId,now,now+REVIEW_TTL_MS,intent.id)
 ]);

 const proof=await env.DB.prepare("SELECT * FROM plan_payment_proofs WHERE id=?").bind(proofId).first();
 const updated=await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE id=?").bind(intent.id).first();
 const owner=await env.DB.prepare("SELECT name,email FROM users WHERE id=?").bind(intent.owner_id).first();
 await notifyAdminsPaymentSubmitted(env,{intent:updated,proof,store,owner,origin:new URL(request.url).origin});

 const mismatch=reported!==null&&reported!==Number(intent.amount_egp);
 return json({
  ok:true,
  stage:STAGE.AWAITING_REVIEW,
  intent_id:intent.id,
  amount_egp:Number(intent.amount_egp),
  reported_amount_egp:reported,
  amount_matches:reported===null?null:!mismatch,
  mismatch_egp:mismatch?Number(intent.amount_egp)-reported:0,
  message:mismatch
   ?"وصلنا إثبات التحويل. المبلغ اللي كتبته مختلف عن المطلوب، والإدارة هتراجعه قبل ما تفعّل الباقة."
   :"وصلنا إثبات التحويل. الإدارة هتراجع الدفعة وتفعّل الباقة، وغالبًا خلال ساعات."
 },201);
}
