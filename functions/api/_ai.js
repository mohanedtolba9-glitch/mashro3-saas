import {json,fail,clean} from "./_lib.js";

export const AI_DAILY_LIMIT=150;
const MODEL="@cf/zai-org/glm-4.7-flash";
const DAY=()=>new Date().toISOString().slice(0,10);

async function ensureUsage(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS ai_daily_usage (day TEXT PRIMARY KEY, used INTEGER NOT NULL DEFAULT 0, limit_count INTEGER NOT NULL DEFAULT 150, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
}
export async function usageSnapshot(env){
 await ensureUsage(env);
 const day=DAY();
 const row=await env.DB.prepare("SELECT used,limit_count FROM ai_daily_usage WHERE day=?").bind(day).first();
 const used=Math.max(0,Number(row?.used||0)),limit=Math.max(1,Number(row?.limit_count||AI_DAILY_LIMIT));
 return {day,limit,used,remaining:Math.max(0,limit-used),resetAt:"00:00 UTC"};
}
async function reserve(env){
 await ensureUsage(env);
 const day=DAY();
 const row=await env.DB.prepare("INSERT INTO ai_daily_usage(day,used,limit_count) VALUES(?,1,?) ON CONFLICT(day) DO UPDATE SET used=used+1,updated_at=CURRENT_TIMESTAMP WHERE used<limit_count RETURNING used,limit_count").bind(day,AI_DAILY_LIMIT).first();
 return row?{day,used:Number(row.used),limit:Number(row.limit_count)}:null;
}
async function release(env,day){
 await env.DB.prepare("UPDATE ai_daily_usage SET used=MAX(0,used-1),updated_at=CURRENT_TIMESTAMP WHERE day=?").bind(day).run();
}
async function exhaust(env,day){
 await env.DB.prepare("UPDATE ai_daily_usage SET used=limit_count,updated_at=CURRENT_TIMESTAMP WHERE day=?").bind(day).run();
}
export async function runKhofashAI({env,messages,system}){
 const slot=await reserve(env);
 if(!slot)return {response:fail("الخدمة متوقفة مؤقتًا. حاول مرة أخرى لاحقًا.",429),quota:true};
 try{
  if(!env.AI?.run)throw new Error("AI binding missing");
  const result=await env.AI.run(MODEL,{messages:[{role:"system",content:system},...messages],max_tokens:350,temperature:0.25});
  const answer=clean(result?.response??result?.choices?.[0]?.message?.content??"",5000);
  if(!answer)throw new Error("Empty AI response");
  return {response:json({ok:true,answer,model:MODEL,usage:await usageSnapshot(env)}),quota:false};
 }catch(error){
  const detail=String(error?.message||error);
  if(/4006|daily free allocation|quota|neurons/i.test(detail)){
   await exhaust(env,slot.day);
   return {response:fail("الخدمة متوقفة مؤقتًا. حاول مرة أخرى لاحقًا.",429),quota:true};
  }
  await release(env,slot.day);
  console.error("KHOFASH AI request failed",detail);
  return {response:fail("الخدمة غير متاحة حاليًا. حاول مرة أخرى بعد قليل.",503),quota:false};
 }
}
export function normalizeMessages(input,maxMessages=6,maxChars=1200){
 if(!Array.isArray(input))return [];
 return input.slice(-maxMessages).map(item=>{
  const role=item?.role==="assistant"?"assistant":item?.role==="user"?"user":null;
  return role?{role,content:clean(item.content,maxChars)}:null;
 }).filter(item=>item&&item.content);
}
