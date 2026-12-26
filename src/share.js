/* Store sharing helpers used by the merchant dashboard.
 *
 * Three things a merchant does with a store link: send it on WhatsApp, print a
 * QR code for the shop, and post a share card as a story. This module holds the
 * URL shapes and the card layout so they can be tested without a browser.
 */

export function storeUrl(origin, slug) {
  return `${String(origin).replace(/\/$/, "")}/s/${encodeURIComponent(String(slug))}`;
}

export function productUrl(origin, slug, productId) {
  return `${storeUrl(origin, slug)}/p/${encodeURIComponent(String(productId))}`;
}

/* The Arabic-first WhatsApp message: store name, what to do, then the link. */
export function shareMessage({ origin, slug, name, lang = "ar", product }) {
  const link = product ? productUrl(origin, slug, product.id) : storeUrl(origin, slug);
  const storeName = String(name || "").trim() || (lang === "ar" ? "متجري" : "My store");
  if (lang === "ar") {
    const head = product
      ? `🛍️ ${String(product.name || "").trim() || storeName} من ${storeName}`
      : `🛍️ متجر ${storeName}`;
    return `${head}\nاطلب أونلاين والدفع عند الاستلام 👇\n${link}`;
  }
  const head = product ? `🛍️ ${String(product.name || "").trim() || storeName} from ${storeName}` : `🛍️ ${storeName}`;
  return `${head}\nOrder online, pay on delivery 👇\n${link}`;
}

export function whatsappShareUrl(options) {
  return `https://wa.me/?text=${encodeURIComponent(shareMessage(options))}`;
}

/* The merchant's own order button, off unless the store switched it on.
 *
 * The message names the store so the merchant knows where the chat came from, and the
 * product when the customer is on a product page, plus the link so the merchant can
 * open the same page. The number is always the store's saved one; nothing here decides
 * whether the button exists, and no platform number is ever used.
 */
export function whatsappOrderMessage({ name, lang = "ar", product, origin, slug }) {
  const storeName = String(name || "").trim() || (lang === "ar" ? "المتجر" : "the store");
  const link = product ? productUrl(origin, slug, product.id) : storeUrl(origin, slug);
  const productName = String(product?.name || "").trim();
  if (lang === "ar") {
    return productName
      ? `مرحبًا، وصلت من ${storeName} على BAYNZO. عايز أطلب: ${productName}\n${link}`
      : `مرحبًا، وصلت من ${storeName} على BAYNZO. عايز أستفسر عن المنتجات المتاحة.\n${link}`;
  }
  return productName
    ? `Hi, I'm coming from ${storeName} on BAYNZO. I'd like to order: ${productName}\n${link}`
    : `Hi, I'm coming from ${storeName} on BAYNZO. I'd like to ask about the products you have.\n${link}`;
}

export function whatsappOrderUrl({ number, ...rest }) {
  const digits = String(number || "").replace(/\D/g, "");
  if (!digits) return "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(whatsappOrderMessage(rest))}`;
}

/* Mirrors functions/api/_phone.js for the dashboard hint only; the server decides what
 * is stored. Same rules: the four mobile prefixes, with or without the country code. */
export function isEgyptianMobile(value) {
  const digits = String(value ?? "").replace(/[\u0660-\u0669\u06F0-\u06F9]/g, digit => {
    const code = digit.codePointAt(0);
    return String(code - (code >= 0x06f0 ? 0x06f0 : 0x0660));
  }).replace(/[^\d+]/g, "");
  return /^(?:\+?20|0020)?0?1[0125]\d{8}$/.test(digits);
}

export function qrImageUrl(slug, { size = 1024, format = "png", download = false } = {}) {
  const params = new URLSearchParams({ size: String(size), format });
  if (download) params.set("download", "1");
  return `/api/public/store/${encodeURIComponent(String(slug))}/qr?${params.toString()}`;
}

export function shareCardFileName(slug, { product } = {}) {
  const base = `baynzo-${String(slug || "store").replace(/[^a-z0-9-]/gi, "-")}`;
  const short = product ? String(product.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 8) : "";
  return short ? `${base}-${short}-card.png` : `${base}-card.png`;
}

/* Layout for the 1080x1920 story card. Shared so the drawing code and the test
 * agree on the same numbers. */
export function shareCardLayout(width = 1080, height = 1920) {
  const pad = Math.round(width * 0.078);
  const innerWidth = width - pad * 2;
  const imageSize = innerWidth;
  const brandY = pad;
  const titleY = brandY + Math.round(height * 0.05);
  const imageY = titleY + Math.round(height * 0.13);
  const productY = imageY + imageSize + Math.round(height * 0.03);
  const urlHeight = Math.round(height * 0.058);
  const urlY = height - pad - urlHeight - Math.round(height * 0.055);
  return {
    width,
    height,
    pad,
    brand: { x: width - pad, y: brandY, fontSize: Math.round(width * 0.032) },
    title: {
      x: width - pad,
      y: titleY,
      maxWidth: innerWidth,
      fontSize: Math.round(width * 0.082),
      lineHeight: Math.round(width * 0.11),
      maxLines: 2,
    },
    image: { x: pad, y: imageY, width: imageSize, height: imageSize, radius: Math.round(width * 0.04) },
    product: {
      x: width - pad,
      y: productY,
      maxWidth: innerWidth,
      fontSize: Math.round(width * 0.045),
      lineHeight: Math.round(width * 0.062),
      maxLines: 2,
    },
    price: { x: pad, y: productY, fontSize: Math.round(width * 0.05) },
    url: { x: pad, y: urlY, width: innerWidth, height: urlHeight, fontSize: Math.round(width * 0.031) },
    footer: { x: width - pad, y: height - pad, fontSize: Math.round(width * 0.03) },
  };
}

export function shareRoundRect(ctx,x,y,width,height,radius){
 const r=Math.min(radius,width/2,height/2);
 ctx.beginPath();
 ctx.moveTo(x+r,y);
 ctx.arcTo(x+width,y,x+width,y+height,r);
 ctx.arcTo(x+width,y+height,x,y+height,r);
 ctx.arcTo(x,y+height,x,y,r);
 ctx.arcTo(x,y,x+width,y,r);
 ctx.closePath();
}

export function wrapCanvasText(ctx,text,maxWidth,maxLines){
 const words=String(text||"").trim().split(/\s+/).filter(Boolean);
 const lines=[];
 let current="";
 for(const word of words){
  const candidate=current?current+" "+word:word;
  if(ctx.measureText(candidate).width<=maxWidth){current=candidate;continue}
  if(current)lines.push(current);
  current=word;
  if(lines.length===maxLines-1)break;
 }
 if(current&&lines.length<maxLines)lines.push(current);
 if(!lines.length)return [""];
 const used=lines.join(" ").split(/\s+/).filter(Boolean).length;
 if(used<words.length){
  let last=lines[lines.length-1];
  while(last.length>1&&ctx.measureText(last+"…").width>maxWidth)last=last.slice(0,-1);
  lines[lines.length-1]=last+"…";
 }
 return lines.slice(0,maxLines);
}

export async function loadShareCardImage(url){
 const response=await fetch(url,{credentials:"same-origin"});
 if(!response.ok)throw new Error("image unavailable");
 const blob=await response.blob();
 if(!blob.type.startsWith("image/"))throw new Error("not an image");
 return await createImageBitmap(blob);
}

export function drawImageCover(ctx,image,rect){
 const scale=Math.max(rect.width/image.width,rect.height/image.height);
 const width=image.width*scale,height=image.height*scale;
 ctx.drawImage(image,rect.x+(rect.width-width)/2,rect.y+(rect.height-height)/2,width,height);
}

/* Draw the story/post share card. Real pixels in a real canvas, exported as a
 * PNG file by the download button: not a screenshot of the page. */
export async function drawShareCard(canvas,{name,product,url,priceText="",footerText="",imageUrl=null,placeholderUrl=null,labels={}}){
 const layout=shareCardLayout();
 canvas.width=layout.width;canvas.height=layout.height;
 const ctx=canvas.getContext("2d");
 if(!ctx)throw new Error(labels.unsupported||"This browser cannot draw the card");
 try{if(document.fonts?.ready)await document.fonts.ready}catch{}
 const font=(size,weight=700)=>`${weight} ${size}px "Noto Sans Arabic",system-ui,sans-serif`;
 const background=ctx.createLinearGradient(0,0,layout.width,layout.height);
 background.addColorStop(0,"#12283f");background.addColorStop(.55,"#0a1725");background.addColorStop(1,"#050b12");
 ctx.fillStyle=background;ctx.fillRect(0,0,layout.width,layout.height);
 const glow=ctx.createRadialGradient(layout.width*.85,layout.height*.06,0,layout.width*.85,layout.height*.06,layout.width*.95);
 glow.addColorStop(0,"rgba(215,173,85,.34)");glow.addColorStop(1,"rgba(215,173,85,0)");
 ctx.fillStyle=glow;ctx.fillRect(0,0,layout.width,layout.height);

 ctx.textBaseline="alphabetic";
 ctx.direction="ltr";ctx.textAlign="right";ctx.fillStyle="#d7ad55";ctx.font=font(layout.brand.fontSize);
 ctx.fillText("BAYNZO",layout.brand.x,layout.brand.y+layout.brand.fontSize);

 ctx.direction="rtl";ctx.fillStyle="#f7f4ed";ctx.font=font(layout.title.fontSize);
 const titleLines=wrapCanvasText(ctx,name||labels.unnamed||"",layout.title.maxWidth,layout.title.maxLines);
 titleLines.forEach((line,index)=>ctx.fillText(line,layout.title.x,layout.title.y+layout.title.fontSize+index*layout.title.lineHeight));

 const frame=layout.image;
 ctx.save();
 shareRoundRect(ctx,frame.x,frame.y,frame.width,frame.height,frame.radius);
 ctx.clip();
 ctx.fillStyle="#16202c";ctx.fillRect(frame.x,frame.y,frame.width,frame.height);
 let photo=null;
 if(imageUrl){
  try{photo=await loadShareCardImage(imageUrl)}catch{photo=null}
 }
 if(photo)drawImageCover(ctx,photo,frame);
 else{
  if(placeholderUrl){try{const mark=await loadShareCardImage(placeholderUrl);const size=frame.width*.45;ctx.drawImage(mark,frame.x+(frame.width-size)/2,frame.y+(frame.height-size)/2,size,size)}catch{}}
 }
 ctx.restore();
 ctx.save();
 shareRoundRect(ctx,frame.x,frame.y,frame.width,frame.height,frame.radius);
 ctx.strokeStyle="rgba(215,173,85,.5)";ctx.lineWidth=6;ctx.stroke();
 ctx.restore();

 ctx.direction="rtl";ctx.textAlign="right";ctx.fillStyle="#f7f4ed";ctx.font=font(layout.product.fontSize);
 const productLines=wrapCanvasText(ctx,product?.name||name||"",layout.product.maxWidth-layout.width*.28,layout.product.maxLines);
 productLines.forEach((line,index)=>ctx.fillText(line,layout.product.x,layout.product.y+layout.product.fontSize+index*layout.product.lineHeight));
 if(priceText){
  ctx.direction="ltr";ctx.textAlign="left";ctx.fillStyle="#d7ad55";ctx.font=font(layout.price.fontSize);
  // Drop the bidi control marks a formatted price can carry: drawn inside a
  // left-to-right box they flip the currency and the amount around.
  ctx.fillText(String(priceText).replace(/[\u200e\u200f\u202a-\u202e]/g,""),layout.price.x,layout.price.y+layout.price.fontSize);
 }

 const band=layout.url;
 ctx.save();
 shareRoundRect(ctx,band.x,band.y,band.width,band.height,band.height/2);
 ctx.fillStyle="rgba(255,255,255,.08)";ctx.fill();
 ctx.strokeStyle="rgba(215,173,85,.35)";ctx.lineWidth=3;ctx.stroke();
 ctx.restore();
 ctx.direction="ltr";ctx.textAlign="center";ctx.fillStyle="#e7dcc0";
 let shown=String(url||"").replace(/^https?:\/\//,"");
 let urlSize=band.fontSize;
 ctx.font=font(urlSize,400);
 const room=band.width-band.height;
 while(urlSize>band.fontSize*.55&&ctx.measureText(shown).width>room){urlSize-=2;ctx.font=font(urlSize,400)}
 if(ctx.measureText(shown).width>room){
  const head=Math.ceil(shown.length*.6),tail=Math.max(6,Math.floor(shown.length*.3));
  shown=shown.slice(0,head)+"…"+shown.slice(shown.length-tail);
  while(shown.length>10&&ctx.measureText(shown).width>room)shown=shown.slice(0,head-1)+"…"+shown.slice(shown.length-tail);
 }
 ctx.fillText(shown,band.x+band.width/2,band.y+band.height/2+urlSize*.36);

 ctx.direction="rtl";ctx.textAlign="right";ctx.fillStyle="#c9c1b3";ctx.font=font(layout.footer.fontSize,400);
 ctx.fillText(footerText,layout.footer.x,layout.footer.y);
 return layout;
}
