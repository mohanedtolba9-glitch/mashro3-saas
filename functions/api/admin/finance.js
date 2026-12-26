import {json,fail,body,clean,id,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const [paid,renewals,expenses]=await Promise.all([
  env.DB.prepare("SELECT id,amount_egp,requested_plan requested_plan,created_at,'اشتراك باقة' description,'plan' source_type FROM plan_payment_intents WHERE status='completed' ORDER BY created_at DESC LIMIT 500").all(),
  env.DB.prepare("SELECT id,amount_egp,'تجديد اشتراك' description,created_at,'renewal' source_type FROM renewal_requests WHERE status='approved' ORDER BY created_at DESC LIMIT 500").all(),
  env.DB.prepare("SELECT id,amount_egp,category,description,created_at,'expense' source_type FROM platform_expenses ORDER BY created_at DESC LIMIT 500").all()
 ]);
 const entries=[...(paid.results||[]),...(renewals.results||[]),...(expenses.results||[])].map(x=>({...x,amount_egp:Number(x.amount_egp||0)})).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 const monthlyMap=new Map();
 for(const e of entries){const month=String(e.created_at||"").slice(0,7);if(!/^\d{4}-\d{2}$/.test(month))continue;const x=monthlyMap.get(month)||{month,revenue:0,expenses:0};if(e.source_type==="expense")x.expenses+=e.amount_egp;else x.revenue+=e.amount_egp;monthlyMap.set(month,x);}
 const now=new Date(),current=now.toISOString().slice(0,7),previous=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString().slice(0,7);
 const monthly=[...monthlyMap.values()].sort((a,b)=>a.month.localeCompare(b.month)).slice(-12).map(x=>({...x,profit:x.revenue-x.expenses}));
 const sum=month=>{const x=monthlyMap.get(month)||{revenue:0,expenses:0};return {revenue:x.revenue,expenses:x.expenses,profit:x.revenue-x.expenses};};
 const cur=sum(current),prev=sum(previous),pct=(a,b)=>b===0?(a===0?0:null):((a-b)/Math.abs(b))*100;
 const profit_margin_pct=cur.revenue>0?(cur.profit/cur.revenue)*100:null;
 return json({summary:{...cur,profit_margin_pct,revenue_change_pct:pct(cur.revenue,prev.revenue),expense_change_pct:pct(cur.expenses,prev.expenses),profit_change_pct:pct(cur.profit,prev.profit),current_month:current,previous_month:previous},monthly,entries:entries.slice(0,250)});
}
export async function onRequestPost({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const amount=Number(d.amount_egp!==undefined?d.amount_egp:d.amount),description=clean(d.description,240);
 /* The console's expense form sends the category as a key (operations, hosting,
    marketing, fees, other) while the ledger stores and shows the Arabic label. Both
    spellings are accepted here; anything else is refused rather than saved unlabelled. */
 const CATEGORY_LABELS={operations:"تشغيل",hosting:"استضافة وخدمات",marketing:"تسويق وإعلانات",fees:"عمولات ورسوم",other:"أخرى"};
 const requestedCategory=clean(d.category,50),category=CATEGORY_LABELS[requestedCategory]||requestedCategory;
 if(!Number.isFinite(amount)||amount<=0||amount>100000000||!description)return fail("أدخل قيمة مصروف صحيحة ووصفًا واضحًا");
 if(!Object.values(CATEGORY_LABELS).includes(category))return fail("تصنيف المصروف غير صالح");
 const expenseId=id();
 await env.DB.prepare("INSERT INTO platform_expenses(id,amount_egp,category,description) VALUES(?,?,?,?)").bind(expenseId,amount,category,description).run();
 return json({ok:true,id:expenseId,amount_egp:amount,category,category_key:requestedCategory in CATEGORY_LABELS?requestedCategory:null},201);
}