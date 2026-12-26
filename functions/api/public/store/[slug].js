import {json,fail,getPublicStore} from "../../_lib.js";
import {loadProductOptions} from "../../_variants.js";
import {whatsappNumber} from "../../_phone.js";
export async function onRequestGet({env,params}) {
 const store=await getPublicStore(env,params.slug);
 if(!store)return fail("Store not found",404);
 const r=await env.DB.prepare("SELECT id,name,description,price,stock,image_url FROM products WHERE store_id=? AND active=1 ORDER BY created_at DESC").bind(store.id).all();
 const rows=r.results||[];
 /* A product with options is sold by combination, so its own stock column says
    nothing about what a customer can actually buy: availability is the sum of
    its live combinations, and a product with none left drops off the shelf the
    same way a product with no stock does. */
 const optionMap=await loadProductOptions(env,rows.map(row=>row.id));
 const products=rows.map(row=>{
  const extra=optionMap.get(row.id)||{options:[],variants:[]};
  const variants=extra.variants.filter(variant=>variant.active);
  const options=extra.options.map(option=>({name:option.name,values:option.values}));
  const available=options.length?variants.reduce((sum,variant)=>sum+variant.stock,0):Number(row.stock||0);
  return {
   ...row,
   stock:available,
   options,
   variants:variants.map(variant=>({id:variant.id,combination:variant.combination,label:variant.label,stock:variant.stock,price_delta:variant.price_delta})),
  };
 }).filter(product=>Number(product.stock)>0);
 /* The order button is the merchant's choice: only a store that switched it on and has
  a number we can actually open a chat with gets one. The number is the store's own,
  normalised here so the storefront never has to guess and no number is hardcoded. */
 const orderNumber=Number(store.whatsapp_order_enabled)===1?whatsappNumber(store.whatsapp_phone):"";
 const publicStore={id:store.id,name:store.name,slug:store.slug,description:store.description,phone:store.phone,whatsapp_phone:store.whatsapp_phone,delivery_fee:store.delivery_fee,payment_instructions:store.payment_instructions,theme_id:store.theme_id||'classic-white',whatsapp_order:orderNumber?{number:orderNumber}:null};
 return json({store:publicStore,products});
}
