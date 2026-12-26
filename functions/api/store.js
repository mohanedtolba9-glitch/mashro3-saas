import {json,fail,body,clean,slugify,transliterateSlug,userFrom,getStore,planRefused} from "./_lib.js";
import {whatsappNumber} from "./_phone.js";
import {THEME_ACCESS,canUseTheme,storeAllows} from "./_plan-catalog.js";
export async function onRequestPut({request,env}){
 const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);const activeStore=await getStore(env,u.id);if(!activeStore)return fail("Store subscription is inactive",403);
 const d=await body(request);if(!d)return fail("Invalid data");
 const name=clean(d.name,80),slug=slugify(d.slug)||transliterateSlug(d.name),description=clean(d.description,500),phone=clean(d.phone,30);
 const whatsapp=clean(d.whatsapp_phone,30),instructions=clean(d.payment_instructions,1000),telegramChatId=clean(d.telegram_chat_id,32);
 // The WhatsApp order button is optional and off by default. A request that does not
 // carry the field at all (an older dashboard bundle) leaves the merchant's choice alone
 // instead of silently switching the button off.
 const whatsappOrderRaw=d.whatsapp_order_enabled;
 const whatsappOrderEnabled=whatsappOrderRaw===undefined||whatsappOrderRaw===null?null:(whatsappOrderRaw===true||whatsappOrderRaw==="true"||whatsappOrderRaw==="on"||whatsappOrderRaw==="1"||whatsappOrderRaw===1?1:0);
 // Turning the WhatsApp order button on is a business-plan capability; turning it
 // off is always allowed, and leaving the field out changes nothing.
 if(whatsappOrderEnabled===1&&!storeAllows(activeStore,"whatsapp-order-button"))return planRefused(activeStore,"whatsapp-order-button","زر «اطلب على واتساب» متاح في باقة أعمال.");
 const delivery=Number(d.delivery_fee);
 const themeId=String(d.theme_id||activeStore.theme_id||"classic-white");
 if(!Object.prototype.hasOwnProperty.call(THEME_ACCESS,themeId)||!canUseTheme(activeStore.plan,themeId))return fail("This theme requires a higher subscription plan",403);
 if(name.length<2||slug.length<3)return fail("Store name and URL slug are required");
 if(!Number.isSafeInteger(delivery)||delivery<0||delivery>1000000)return fail("Delivery fee must be a valid non-negative amount");
 if(whatsapp&&!/^\+?[0-9\s()-]{8,20}$/.test(whatsapp))return fail("Enter a valid WhatsApp number");
 if(telegramChatId&&!/^-?[0-9]{1,20}$/.test(telegramChatId))return fail("Enter a valid Telegram Chat ID");
 const conflict=await env.DB.prepare("SELECT id FROM stores WHERE slug=? AND owner_id<>?").bind(slug,u.id).first();
 if(conflict)return fail("This store URL is already in use",409);
 const result=await env.DB.prepare("UPDATE stores SET name=?,slug=?,description=?,phone=?,whatsapp_phone=?,payment_instructions=?,delivery_fee=?,theme_id=?,telegram_chat_id=?,whatsapp_order_enabled=COALESCE(?,whatsapp_order_enabled) WHERE owner_id=?").bind(name,slug,description,phone,whatsapp,instructions,delivery,themeId,telegramChatId,whatsappOrderEnabled,u.id).run();
 if(!result.meta?.changes)return fail("Store not found",404);
 const saved=await getStore(env,u.id);
 // Told plainly so the dashboard can prompt for a number instead of leaving the
 // merchant wondering why the button is on and the storefront shows nothing.
 return json({store:saved,whatsapp_order_ready:Number(saved?.whatsapp_order_enabled)===1&&Boolean(whatsappNumber(saved?.whatsapp_phone))});
}
