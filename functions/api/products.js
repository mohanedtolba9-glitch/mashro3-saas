import {json,fail,body,clean,id,userFrom,getStore,getPlan,planRefused} from "./_lib.js";
import {storeAllows} from "./_plan-catalog.js";
import {recordAcquisitionEvent} from "./_analytics.js";
import {normalizeOptions,saveProduct} from "./_variants.js";
import {normalizeImages,saveProductImages,ImageUrlError} from "./_product-images.js";
import {parseLowStockThreshold} from "./_stock.js";
const SAVE_FAILED="مقدرناش نضيف المنتج. مفيش حاجة اتسجلت — جرّب تحفظ تاني بعد لحظة.";
export async function onRequestPost({request,env}){const u=await userFrom(request,env);if(!u)return fail("Please sign in",401);const s=await getStore(env,u.id),d=await body(request);if(!s||!d)return fail("Invalid data");const plan=await getPlan(env,s.plan);const count=await env.DB.prepare("SELECT COUNT(*) total FROM products WHERE store_id=? AND active=1").bind(s.id).first();if(plan&&Number(plan.products_limit)>=0&&Number(count?.total||0)>=Number(plan.products_limit))return fail("Your plan product limit has been reached. Upgrade your plan to add more products.",403);/* Two capabilities on this write: options and a gallery. A product without them
   saves exactly as before, and a store on a plan that does not include them is
   refused here rather than only in the dashboard. */
 if(Array.isArray(d.options)&&d.options.length>0&&!storeAllows(s,"product-options"))return planRefused(s,"product-options","خيارات المنتج (المقاس واللون) متاحة من باقة بداية.");
 if(Array.isArray(d.images)&&d.images.length>1&&!storeAllows(s,"product-images-multiple"))return planRefused(s,"product-images-multiple","أكتر من صورة للمنتج متاح من باقة بداية.");
 let images=null;try{images=normalizeImages(d.images)}catch(error){if(error instanceof ImageUrlError)return fail("Image URL must start with https://");throw error}
 /* The first image is the cover and is written to image_url, so the grid, the
    share card and the gallery all read the same picture. */
 const name=clean(d.name,120),description=clean(d.description,500),price=Number(d.price),stock=Number(d.stock),image=images&&images.length?images[0]:clean(d.image_url,500);if(name.length<2||!Number.isSafeInteger(price)||price<0||!Number.isSafeInteger(stock)||stock<0)return fail("Check the product name, price and stock");if(image&&!/^https:\/\/\S+$/i.test(image))return fail("Image URL must start with https://");const threshold=parseLowStockThreshold(d.low_stock_threshold);if(threshold===undefined)return fail("حد التنبيه لازم يكون رقم صحيح من 0 لـ 100000، أو سيبه فاضي");const pid=id();const options=normalizeOptions(d.options);/* The product and its combinations land in one transaction, so a failure leaves no half-created product behind. */try{await saveProduct(env,{storeId:s.id,productId:pid,product:{created:true,name,description,price,stock,image_url:image,low_stock_threshold:threshold},options,variants:d.variants})}catch{return fail(SAVE_FAILED,500,"product_save_failed")}
 if(images&&images.length)await saveProductImages(env,{storeId:s.id,productId:pid,images});if(Number(count?.total||0)===0)await recordAcquisitionEvent(request,env,"first_product_created","/dashboard/products");return json({ok:true,id:pid,low_stock_threshold:threshold},201)}
