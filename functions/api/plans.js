import {json} from "./_lib.js";
export async function onRequestGet({env}) {
 const r=await env.DB.prepare("SELECT code,name,monthly_price,description,is_active,sort_order FROM plans WHERE is_active=1 ORDER BY sort_order ASC").all();
 return json({plans:r.results||[]});
}
