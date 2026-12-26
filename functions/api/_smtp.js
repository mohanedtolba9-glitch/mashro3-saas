/* A small SMTP client for sending through Google's own relay.

   BAYNZO sends as baynzo.team@gmail.com, and only Google may send mail that
   carries a gmail.com From header (see docs/BAYNZO_EMAIL_SETUP.md). Google
   accepts that from its SMTP relay with an app password, so this module speaks
   just enough SMTP for one transactional message: implicit TLS, AUTH LOGIN,
   one recipient, a multipart/alternative body and QUIT.

   The connector is injected so the protocol can be exercised in Node against a
   local fake server (scripts/test-smtp.mjs) without any Google credentials.
*/
const CRLF = "\r\n";

function utf8ToBase64(value) {
  const bytes = new TextEncoder().encode(String(value ?? ""));
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function wrapBase64(value, width = 76) {
  const lines = [];
  for (let i = 0; i < value.length; i += width) lines.push(value.slice(i, i + width));
  return lines.join(CRLF);
}

export function encodeHeaderValue(value) {
  const text = String(value ?? "").replace(/[\r\n]+/g, " ").trim();
  // eslint-disable-next-line no-control-regex
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  return "=?UTF-8?B?" + utf8ToBase64(text) + "?=";
}

export function buildMime({ from, fromName, to, subject, text, html, replyTo, date }) {
  const boundary = "baynzo-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const headers = [
    "From: " + (fromName ? encodeHeaderValue(fromName) + " <" + from + ">" : from),
    "To: <" + to + ">",
    "Subject: " + encodeHeaderValue(subject),
    "Date: " + (date || new Date().toUTCString()),
    "Message-ID: <" + boundary + "@" + String(from).split("@")[1] + ">",
    "MIME-Version: 1.0",
    "X-Mailer: BAYNZO",
  ];
  if (replyTo) headers.push("Reply-To: <" + replyTo + ">");
  headers.push('Content-Type: multipart/alternative; boundary="' + boundary + '"');

  const parts = [
    "--" + boundary,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(utf8ToBase64(text)),
    "--" + boundary,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(utf8ToBase64(html)),
    "--" + boundary + "--",
    "",
  ];
  return headers.join(CRLF) + CRLF + CRLF + parts.join(CRLF);
}

export async function smtpSend(options) {
  const {
    connect,
    host = "smtp.gmail.com",
    port = 465,
    user,
    password,
    from,
    fromName,
    to,
    subject,
    text,
    html,
    replyTo,
    timeoutMs = 15000,
  } = options || {};
  if (typeof connect !== "function") throw new Error("SMTP connector missing.");
  if (!user || !password) throw new Error("SMTP credentials missing.");

  const socket = connect({ hostname: host, port }, { secureTransport: "on" });
  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;

  const timer = new Promise((_, reject) => {
    setTimeout(() => reject(new Error("SMTP timeout.")), timeoutMs);
  });

  async function readReply() {
    for (;;) {
      const lines = buffer.split(CRLF);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/^\d{3} /.test(line)) {
          const reply = lines.slice(0, i + 1);
          buffer = lines.slice(i + 1).join(CRLF);
          return { code: Number(line.slice(0, 3)), lines: reply };
        }
      }
      const chunk = await Promise.race([reader.read(), timer]);
      if (chunk.done) throw new Error("SMTP connection closed early.");
      buffer += decoder.decode(chunk.value, { stream: true });
    }
  }

  async function command(line, expected) {
    await writer.write(new TextEncoder().encode(line + CRLF));
    const reply = await readReply();
    if (expected && !expected.includes(reply.code)) {
      throw new Error("SMTP rejected " + line.split(" ")[0] + " with " + reply.code + ".");
    }
    return reply;
  }

  try {
    const greeting = await Promise.race([readReply(), timer]);
    if (greeting.code !== 220) throw new Error("SMTP greeting failed with " + greeting.code + ".");
    await command("EHLO baynzo.local", [250]);
    await command("AUTH LOGIN", [334]);
    await command(utf8ToBase64(user), [334]);
    await command(utf8ToBase64(password), [235]);
    await command("MAIL FROM:<" + from + ">", [250]);
    await command("RCPT TO:<" + to + ">", [250, 251]);
    await command("DATA", [354]);
    const message = buildMime({ from, fromName, to, subject, text, html, replyTo });
    await writer.write(new TextEncoder().encode(message + "." + CRLF));
    const accepted = await readReply();
    if (accepted.code !== 250) throw new Error("SMTP refused the message with " + accepted.code + ".");
    await command("QUIT", [221]).catch(() => {});
    finished = true;
    return { ok: true, id: (message.match(/^Message-ID: <([^>]+)>/m) || [])[1] || "" };
  } finally {
    try { await writer.close(); } catch {}
    try { reader.releaseLock(); } catch {}
    try { if (!finished) socket.close?.(); } catch {}
  }
}
