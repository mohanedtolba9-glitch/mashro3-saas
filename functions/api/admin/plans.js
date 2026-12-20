import {json,fail,body,clean,requireAdmin} from "../_lib.js";
const allowed=new Set(["free","starter","pro","business"]);
export async function onRequestPatch({request,env}) {
 if(!await requireAdmin(request,env)) return fail("Administrator sign-in required",401);
 const data=await body(request); if(!data||!Array.isArray(data.plans)) return fail("Invalid plans payload");
 if(data.plans.length!==4||new Set(data.plans.map(x=>x.code)).size!==4||data.plans.some(x=>!allowed.has(x.code))) return fail("All four plan records are required");
 for(const p of data.plans){
  const price=Number(p.monthly_price),name=clean(p.name,32),description=clean(p.description,180);
  if(!Number.isSafeInteger(price)||price<0||price>10000000||name.length<2||!description) return fail("Check plan names, descriptions and prices");
  if(p.code==="free"&&price!==0) return fail("The Free plan must remain free");
 }
 const statements=data.plans.map(p=>env.DB.prepare("UPDATE plans SET name=?,monthly_price=?,description=?,is_active=?,updated_at=CURRENT_TIMESTAMP WHERE code=?").bind(clean(p.name,32),Number(p.monthly_price),clean(p.description,180),p.is_active?1:0,p.code));
 await env.DB.batch(statements);
 const r=await env.DB.prepare("SELECT code,name,monthly_price,description,is_active,sort_order FROM plans ORDER BY sort_order ASC").all();
 return json({ok:true,plans:r.results||[]});
}
