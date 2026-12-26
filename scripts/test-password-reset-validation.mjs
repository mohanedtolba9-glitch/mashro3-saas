import assert from "node:assert/strict";
import { onRequestPost as resetRequest } from "../functions/api/auth/password-reset/request.js";
import { onRequestPost as resendVerification } from "../functions/api/auth/verification/resend.js";

const call = (handler, path, email) => handler({
  request: new Request("https://baynzo.test" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email })
  }),
  env: {}
});

// "owner@example.com" contains the letter s, which the old shared pattern
// rejected because it was written with a doubled backslash. Every address that
// reaches the mailer-configuration check proves the format gate lets it through.
for (const [handler, path] of [[resetRequest, "/api/auth/password-reset/request"], [resendVerification, "/api/auth/verification/resend"]]) {
  const valid = await call(handler, path, "owner@example.com");
  assert.equal(valid.status, 503, path + " must accept a valid address and reach the mailer-configuration check");
  assert.equal((await valid.json()).code, "email_not_configured");
  const dotted = await call(handler, path, "owner.name+shop@sub.example.co.uk");
  assert.equal(dotted.status, 503, path + " must accept a dotted address with a plus tag");
  const invalid = await call(handler, path, "not-an-email");
  assert.equal(invalid.status, 400, path + " must reject a malformed address");
  assert.equal((await invalid.json()).code, "invalid_input");
}
console.log("Reset and verification endpoints accept real addresses (including ones containing s) and reject malformed ones; delivery needs a configured transport.");
