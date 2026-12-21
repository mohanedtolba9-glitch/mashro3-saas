import {json,fail,body,clean,slugify,userFrom,getStore} from "./_lib.js";
export async function onRequestPut({request,env}){
 const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);const activeStore=await getStore(env,u.id);if(!activeStore)return fail("Store subscription is inactive",403);
 const d=await body(request);if(!d)return fail("Invalid data");
 const name=clean(d.name,80),slug=slugify(d.slug),description=clean(d.description,500),phone=clean(d.phone,30);
 const whatsapp=clean(d.whatsapp_phone,30),instructions=clean(d.payment_instructions,1000),telegramChatId=clean(d.telegram_chat_id,32);
 const delivery=Number(d.delivery_fee);
 const themeId=String(d.theme_id||activeStore.theme_id||"classic-white");
 const themeAccess={"classic-white":0,"minimal-sand":0,"clean-blue":0,"urban-dark":1,"botanical":1,"royal-gold":2,"ocean-glass":2,"obsidian-luxe":3,"midnight-violet":3,"emerald-elite":3};
 const tierAccess={free:0,starter:1,pro:2,business:3};
 if(!Object.prototype.hasOwnProperty.call(themeAccess,themeId)||themeAccess[themeId]>(tierAccess[activeStore.plan]??0))return fail("This theme requires a higher subscription plan",403);
 if(name.length<2||slug.length<3)return fail("Store name and URL slug are required");
 if(!Number.isSafeInteger(delivery)||delivery<0||delivery>1000000)return fail("Delivery fee must be a valid non-negative amount");
 if(whatsapp&&!/^\+?[0-9\s()-]{8,20}$/.test(whatsapp))return fail("Enter a valid WhatsApp number");
 if(telegramChatId&&!/^-?[0-9]{1,20}$/.test(telegramChatId))return fail("Enter a valid Telegram Chat ID");
 const conflict=await env.DB.prepare("SELECT id FROM stores WHERE slug=? AND owner_id<>?").bind(slug,u.id).first();
 if(conflict)return fail("This store URL is already in use",409);
 const result=await env.DB.prepare("UPDATE stores SET name=?,slug=?,description=?,phone=?,whatsapp_phone=?,payment_instructions=?,delivery_fee=?,theme_id=?,telegram_chat_id=? WHERE owner_id=?").bind(name,slug,description,phone,whatsapp,instructions,delivery,themeId,telegramChatId,u.id).run();
 if(!result.meta?.changes)return fail("Store not found",404);
 return json({store:await getStore(env,u.id)});
}
