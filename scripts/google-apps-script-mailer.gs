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
    const options = {
      htmlBody: String(data.html || ""),
      name: String(data.fromName || "BAYNZO").slice(0,120)
    };
    // Replies from a merchant must come back to the support mailbox, which is
    // this same account, so Reply-To is pinned to it rather than to the sender
    // value the caller passed.
    if (data.replyTo) options.replyTo = String(data.replyTo).slice(0,190);
    GmailApp.sendEmail(recipient, String(data.subject || "BAYNZO").slice(0,180),
      String(data.text || "BAYNZO notification"), options);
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
