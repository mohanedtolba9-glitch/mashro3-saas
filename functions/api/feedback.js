import {json,fail,body,clean,id,userFrom,getStore} from "./_lib.js";
export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const d=await body(request);if(!d)return fail("Invalid feedback");
 const rating=Number(d.rating),message=clean(d.message,1200);
 if(!Number.isInteger(rating)||rating<1||rating>5)return fail("Choose a rating from 1 to 5");
 const recent=await env.DB.prepare("SELECT id FROM customer_feedback WHERE owner_id=? AND created_at>=datetime('now','-1 day') LIMIT 1").bind(user.id).first();
 if(recent)return fail("You have already sent feedback recently. Thank you.",429);
 const feedbackId=id();
 await env.DB.prepare("INSERT INTO customer_feedback(id,store_id,owner_id,rating,message) VALUES(?,?,?,?,?)").bind(feedbackId,store.id,user.id,rating,message).run();
 return json({ok:true,id:feedbackId},201);
}
