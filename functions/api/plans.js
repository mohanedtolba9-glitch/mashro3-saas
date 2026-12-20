import {json} from "./_lib.js";
export async function onRequestGet({env}) {
 let r;
 try{r=await env.DB.prepare("SELECT code,name,monthly_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count FROM plans WHERE is_active=1 ORDER BY sort_order ASC").all();}
 catch{r=await env.DB.prepare("SELECT code,name,monthly_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support FROM plans WHERE is_active=1 ORDER BY sort_order ASC").all();r.results=(r.results||[]).map(p=>({...p,theme_count:({free:3,starter:5,pro:7,business:10}[p.code]||3)}));}
 return json({plans:r.results||[]});
}
