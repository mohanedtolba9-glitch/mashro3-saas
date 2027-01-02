import {json,fail,getPublicStore} from "../../_lib.js";
import {loadProductOptions} from "../../_variants.js";
import {whatsappNumber} from "../../_phone.js";
import {imagesByProduct} from "../../_product-images.js";
import {publicMarketingSettings,readMarketingSettings} from "../../_marketing-email.js";
import {normalizeLayoutTemplate} from "../../_layout-templates.js";
export async function onRequestGet({env,params}) {
 const store=await getPublicStore(env,params.slug);
 if(!store)return fail("Store not found",404);
 const r=await env.DB.prepare("SELECT id,name,description,price,stock,image_url FROM products WHERE store_id=? AND active=1 ORDER BY created_at DESC").bind(store.id).all();
 const rows=r.results||[];
 /* A product with options is sold by combination, so its own stock column says
    nothing about what a customer can actually buy: availability is the sum of
    its live combinations.

    A product with nothing left stays on the shelf, flagged sold_out. It used to
    be filtered out of this list, which meant a customer who had the product's
    link, or who had it in a cart, found nothing at all instead of a product the
    store simply cannot sell right now. Archived and unpublished products are
    still excluded by the query above (active=1); this is only about stock. */
 const optionMap=await loadProductOptions(env,rows.map(row=>row.id));
 /* Each product carries its ordered gallery. A product with no rows in
    product_images keeps rendering its image_url exactly as before. */
 const gallery=await imagesByProduct(env,store.id);
 const products=rows.map(row=>{
  const extra=optionMap.get(row.id)||{options:[],variants:[]};
  const variants=extra.variants.filter(variant=>variant.active);
  const options=extra.options.map(option=>({name:option.name,values:option.values}));
  const available=options.length?variants.reduce((sum,variant)=>sum+variant.stock,0):Number(row.stock||0);
  return {
   ...row,
   images:gallery.get(row.id)||[],
   stock:available,
   sold_out:available<=0,
   options,
   variants:variants.map(variant=>({id:variant.id,combination:variant.combination,label:variant.label,stock:variant.stock,price_delta:variant.price_delta})),
  };
 });
 /* The order button is the merchant's choice: only a store that switched it on and has
  a number we can actually open a chat with gets one. The number is the store's own,
  normalised here so the storefront never has to guess and no number is hardcoded. */
 const orderNumber=Number(store.whatsapp_order_enabled)===1?whatsappNumber(store.whatsapp_phone):"";
 /* The popup is the merchant's choice and carries no customer data: the
    storefront only learns whether to show it and what it says. A store with it
    off gets null and renders exactly as it did before. */
 const marketing=publicMarketingSettings(await readMarketingSettings(env,store.id));
  /* The layout the merchant picked. A row written before migration 0056, or a
    value this build does not know, reads as the grid - which is what every
    storefront rendered before the clothing layout existed. */
 const layoutTemplate=normalizeLayoutTemplate(store.layout_template);
 const publicStore={id:store.id,name:store.name,slug:store.slug,description:store.description,phone:store.phone,whatsapp_phone:store.whatsapp_phone,delivery_fee:store.delivery_fee,payment_instructions:store.payment_instructions,theme_id:store.theme_id||'classic-white',layout_template:layoutTemplate,whatsapp_order:orderNumber?{number:orderNumber}:null,marketing};
 return json({store:publicStore,products});
}
