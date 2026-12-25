function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const expected = PropertiesService.getScriptProperties().getProperty("BAYNZO_MAILER_SECRET") || "";
    if (!expected || String(data.secret || "") !== expected) {
      return output({ok:false});
    }
    const recipient = String(data.to || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) return output({ok:false});
    const cache = CacheService.getScriptCache();
    const key = "sent_" + Utilities.base64EncodeWebSafe(recipient.toLowerCase()).slice(0,40);
    if (cache.get(key)) return output({ok:false});
    GmailApp.sendEmail(recipient, String(data.subject || "BAYNZO").slice(0,180),
      String(data.text || "BAYNZO notification"),
      {htmlBody:String(data.html || ""), name:"BAYNZO Team"});
    cache.put(key,"1",60);
    return output({ok:true});
  } catch (error) {
    console.error(error);
    return output({ok:false});
  }
}
function output(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
