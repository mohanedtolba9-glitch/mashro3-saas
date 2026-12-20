import {json} from "./_lib.js";
export async function onRequestGet({env}) {
 const r=await env.DB.prepare("SELECT code,name,monthly_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count FROM plans WHERE is_active=1 ORDER BY sort_order ASC").all();
 return json({plans:r.results||[]});
}
