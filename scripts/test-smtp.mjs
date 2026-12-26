/* Exercises the SMTP conversation in functions/api/_smtp.js against a local
   fake server. No Google credentials, no network: it proves the greeting,
   AUTH LOGIN, envelope, MIME body and QUIT sequence before anything is wired
   to a real mailbox.  Run with: node scripts/test-smtp.mjs  */
import net from "node:net";
import { Duplex } from "node:stream";
import { smtpSend, buildMime, encodeHeaderValue } from "../functions/api/_smtp.js";

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log("PASS " + name); return; }
  failures++;
  console.log("FAIL " + name + (detail ? " — " + detail : ""));
}

const captured = { auth: [], from: "", to: "", data: "" };

const server = net.createServer(socket => {
  let buffer = "";
  let inData = false;
  const send = line => socket.write(line + "\r\n");
  send("220 fake.local ESMTP ready");
  socket.on("data", chunk => {
    buffer += chunk.toString("utf8");
    for (;;) {
      if (inData) {
        const end = buffer.indexOf("\r\n.\r\n");
        if (end < 0) return;
        captured.data = buffer.slice(0, end);
        buffer = buffer.slice(end + 5);
        inData = false;
        send("250 2.0.0 queued as FAKE123");
        continue;
      }
      const idx = buffer.indexOf("\r\n");
      if (idx < 0) return;
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      if (/^EHLO/i.test(line)) { send("250-fake.local"); send("250 AUTH LOGIN PLAIN"); }
      else if (/^AUTH LOGIN/i.test(line)) send("334 VXNlcm5hbWU6");
      else if (captured.auth.length === 0 && /^[A-Za-z0-9+/=]+$/.test(line)) { captured.auth.push(line); send("334 UGFzc3dvcmQ6"); }
      else if (captured.auth.length === 1) { captured.auth.push(line); send("235 2.7.0 accepted"); }
      else if (/^MAIL FROM:/i.test(line)) { captured.from = line; send("250 2.1.0 ok"); }
      else if (/^RCPT TO:/i.test(line)) { captured.to = line; send("250 2.1.5 ok"); }
      else if (/^DATA/i.test(line)) { inData = true; send("354 go ahead"); }
      else if (/^QUIT/i.test(line)) { send("221 bye"); socket.end(); }
      else send("250 ok");
    }
  });
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

const connectFn = () => {
  const socket = net.connect(port, "127.0.0.1");
  const web = Duplex.toWeb(socket);
  return { readable: web.readable, writable: web.writable, close: () => socket.destroy() };
};

const subject = "كود تأكيد حسابك في BAYNZO";
const text = "كودك هو 482913. صالح لمدة 15 دقيقة.";
const html = '<div dir="rtl"><b>482913</b></div>';

const result = await smtpSend({
  connect: connectFn,
  host: "fake.local",
  port,
  user: "baynzo.team@gmail.com",
  password: "app-password-for-test",
  from: "baynzo.team@gmail.com",
  fromName: "BAYNZO",
  to: "merchant@example.com",
  subject,
  text,
  html,
  replyTo: "baynzo.team@gmail.com",
  timeoutMs: 5000,
});

check("smtp reports success", result.ok === true);
check("AUTH sends the username", Buffer.from(captured.auth[0] || "", "base64").toString() === "baynzo.team@gmail.com", captured.auth[0]);
check("AUTH sends the app password", Buffer.from(captured.auth[1] || "", "base64").toString() === "app-password-for-test");
check("envelope sender", captured.from === "MAIL FROM:<baynzo.team@gmail.com>", captured.from);
check("envelope recipient", captured.to === "RCPT TO:<merchant@example.com>", captured.to);
check("From header carries the BAYNZO display name", /^From: (=\?UTF-8\?B\?.+\?=|BAYNZO) <baynzo\.team@gmail\.com>$/m.test(captured.data), (captured.data.match(/^From:.*$/m) || [""])[0]);
check("Subject is RFC 2047 encoded", /^Subject: =\?UTF-8\?B\?/m.test(captured.data));
check("Reply-To is the support inbox", /^Reply-To: <baynzo\.team@gmail\.com>$/m.test(captured.data));
check("body is multipart/alternative", /Content-Type: multipart\/alternative; boundary="/.test(captured.data));

function decodePart(contentType) {
  const sections = captured.data.split(/--baynzo-[^\r\n]+/);
  const section = sections.find(part => part.includes(contentType));
  if (!section) return "";
  const body = section.split("\r\n\r\n").slice(1).join("\r\n\r\n");
  return Buffer.from(body.replace(/[\r\n]/g, ""), "base64").toString("utf8");
}
check("Arabic plain text survives encoding", decodePart("text/plain") === text, decodePart("text/plain"));
check("Arabic HTML survives encoding", decodePart("text/html") === html);
check("MIME keeps CRLF line endings", !/(^|[^\r])\n/.test(captured.data), JSON.stringify((captured.data.match(/(^|[^\r])\n.{0,20}/) || [""])[0]));

const asciiSubject = encodeHeaderValue("BAYNZO code");
check("plain ASCII headers stay readable", asciiSubject === "BAYNZO code", asciiSubject);
check("buildMime refuses header injection", !/^Bcc:/m.test(buildMime({ from: "a@b.cd", to: "d@e.fg", subject: "x\r\nBcc: evil@x.y", text: "t", html: "h" })));

server.close();
if (failures) { console.log("\n" + failures + " check(s) failed."); process.exit(1); }
console.log("\nAll SMTP protocol checks passed.");
