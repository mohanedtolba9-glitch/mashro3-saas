import {json,fail,body,clean,userFrom,getStore,planRefused} from "../_lib.js";
import {storeAllows} from "../_plan-catalog.js";
import {normalizeOptions,saveProduct} from "../_variants.js";
import {normalizeImages,saveProductImages,ImageUrlError} from "../_product-images.js";
import {parseLowStockThreshold} from "../_stock.js";
/* What the merchant reads when the save itself failed. It says the one thing
   that matters: nothing changed, so the old values are still there. */
const SAVE_FAILED="مقدرناش نحفظ التعديل. مفيش حاجة اتغيرت في المنتج — جرّب تحفظ تاني بعد لحظة.";
export async function onRequestPut({request,env,params}){const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);const s=await getStore(env,u.id),d=await body(request);if(!s||!d)return fail("Invalid data");if(d.restore===true){const back=await env.DB.prepare("UPDATE products SET active=1 WHERE id=? AND store_id=? AND active=0").bind(params.id,s.id).run();if(!back.meta.changes)return fail("Product not found or already available",404);return json({ok:true,restored:true,notice:"Product restored. Set its stock before it shows on the storefront again."})}/* Two capabilities on this write: options and a gallery. A product without them
   saves exactly as before, and a store on a plan that does not include them is
   refused here rather than only in the dashboard. */
 if(Array.isArray(d.options)&&d.options.length>0&&!storeAllows(s,"product-options"))return planRefused(s,"product-options","خيارات المنتج (المقاس واللون) متاحة من باقة بداية.");
 if(Array.isArray(d.images)&&d.images.length>1&&!storeAllows(s,"product-images-multiple"))return planRefused(s,"product-images-multiple","أكتر من صورة للمنتج متاح من باقة بداية.");
 let images=null;try{images=normalizeImages(d.images)}catch(error){if(error instanceof ImageUrlError)return fail("Image URL must start with https://");throw error}
 const name=clean(d.name,120),description=clean(d.description,500),price=Number(d.price),stock=Number(d.stock),image=images&&images.length?images[0]:clean(d.image_url,500);if(name.length<2||!Number.isSafeInteger(price)||price<0||!Number.isSafeInteger(stock)||stock<0)return fail("راجع بيانات المنتج");if(image&&!/^https:\/\/\S+$/i.test(image))return fail("Image URL must start with https://");/* The product row and its combinations are written in one transaction, so a
  save either lands whole or not at all.
  Options are written only when the request carries them: an edit that does not
  mention options (a stock fix, a price change from another screen) must not
  wipe a product's combinations. An explicit empty list is how a merchant
  removes them. */
 const hasThreshold=Object.prototype.hasOwnProperty.call(d,"low_stock_threshold"),threshold=hasThreshold?parseLowStockThreshold(d.low_stock_threshold):undefined;if(hasThreshold&&threshold===undefined)return fail("حد التنبيه لازم يكون رقم صحيح من 0 لـ 100000، أو سيبه فاضي");
 try{
  const saved=await saveProduct(env,{storeId:s.id,productId:params.id,product:{created:false,name,description,price,stock,image_url:image,low_stock_threshold:threshold},options:d.options===undefined?undefined:normalizeOptions(d.options),variants:d.variants});
  if(!saved.productChanges)return fail("Product not found",404);
 }catch{return fail(SAVE_FAILED,500,"product_save_failed")}
 /* Images are replaced only when the request carries them, for the same reason:
    a stock fix from another screen must not empty a product's gallery. */
 if(images)await saveProductImages(env,{storeId:s.id,productId:params.id,images});return json({ok:true,low_stock_threshold:hasThreshold?threshold:undefined})}
export async function onRequestDelete({request,env,params}){const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);const s=await getStore(env,u.id);if(!s)return fail("Store not found",404);const r=await env.DB.prepare("UPDATE products SET active=0,stock=0 WHERE id=? AND store_id=? AND active=1").bind(params.id,s.id).run();if(!r.meta.changes)return fail("Product not found",404);return json({ok:true,archived:true})}
