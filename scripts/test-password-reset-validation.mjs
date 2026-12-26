import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/auth/password-reset/request.js";

const call = email => onRequestPost({
  request: new Request("https://baynzo.test/api/auth/password-reset/request", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email })
  }),
  env: {}
});
const valid = await call("owner@example.com");
assert.equal(valid.status, 503, "valid email must pass format validation and reach the explicit mailer-configuration check");
const validBody = await valid.json();
assert.equal(validBody.error, "Email sending is not configured yet.");
const invalid = await call("not-an-email");
assert.equal(invalid.status, 400, "invalid email must still be rejected");
assert.equal((await invalid.json()).error, "Enter a valid email address");
console.log("Password reset email validation passes valid addresses and rejects malformed ones; delivery requires configured mailer secrets.");
