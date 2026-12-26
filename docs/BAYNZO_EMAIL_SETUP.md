# BAYNZO merchant accounts: email, codes and the mail transport

Every BAYNZO merchant account is identified by a real email address. Signup,
sign-in and password recovery all use a six-digit code that arrives in that
inbox. Existing merchants keep working: they are marked verified by migration
`0044`, they are never asked to confirm a mailbox mid-session, and email
recovery is available to them from the first day the transport is configured.

## The sending identity

One address sends every BAYNZO message:

- From: `BAYNZO <baynzo.team@gmail.com>`
- Reply-To: `baynzo.team@gmail.com`
- Nothing else in the platform sends mail, and merchant replies to a BAYNZO
  message land in that same mailbox.

`MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` and `MAIL_REPLY_TO` override the identity
without touching code, so the day BAYNZO owns a domain the switch is
configuration only.

## Why the transport has to be Google

A message whose `From` header is a `@gmail.com` address may only be sent from
Google's own servers. Mailbox providers reject the rest:

- Twilio SendGrid's own documentation states that accounts "can no longer send
  messages using a Gmail, AOL, or Yahoo From address to a domain that checks
  DMARC before accepting mail", and that such messages are refused with
  `550 5.7.1 Unauthenticated email from domain.tld is not accepted due to
  domain's DMARC policy`.
  <https://support.sendgrid.com/hc/en-us/articles/360041356934>
- Gmail treats a `@gmail` From header that did not come from a Gmail server as
  impersonation and enforces against it.
  <https://support.google.com/mail/answer/14229414>

So a free transactional provider (Brevo, SendGrid, Mailjet, Resend) cannot send
this identity to a Gmail or Yahoo inbox, however well the sender address is
verified there. Those drivers exist in `functions/api/_email.js` and become
usable the moment BAYNZO sends from its own domain instead.

## Transports (configuration, not code)

`EMAIL_DRIVER` picks one; with no value the first configured credential wins in
the order below.

| `EMAIL_DRIVER` | Credentials | Notes |
| --- | --- | --- |
| `smtp` | `GMAIL_SMTP_USER`, `GMAIL_SMTP_APP_PASSWORD` | Sends through `smtp.gmail.com:465` with an app password. The shortest owner step: one paste. |
| `apps_script` | `BAYNZO_MAILER_URL`, `BAYNZO_MAILER_SECRET` | Sends through a Google Apps Script web app owned by the same mailbox (`scripts/google-apps-script-mailer.gs`). No app password; one deployment instead. |
| `brevo` | `BREVO_API_KEY` | Only valid once the From address is on a domain BAYNZO controls. |
| `sendgrid` | `SENDGRID_API_KEY` | Same restriction as Brevo. |

Optional: `OTP_PEPPER` keys the code hashes (recommended), `MAIL_FROM_EMAIL`,
`MAIL_FROM_NAME`, `MAIL_REPLY_TO`.

Set these as Cloudflare Pages secrets for the `mashro3-saas` project. Never
commit a value.

### Owner step for the `smtp` transport

1. Sign in to Google as `baynzo.team@gmail.com`.
2. Open <https://myaccount.google.com/apppasswords> (2-Step Verification must be
   on), create an app password named `BAYNZO`, and copy the 16 characters.
3. Paste it into the vault link you were sent. Nothing else.

### Owner step for the `apps_script` transport

1. Sign in to Google as `baynzo.team@gmail.com` and open <https://script.new>.
2. Paste the contents of `scripts/google-apps-script-mailer.gs` into the editor.
3. Project Settings → Script properties → add `BAYNZO_MAILER_SECRET` with a
   random value of 32+ characters.
4. Deploy → New deployment → Web app → Execute as **Me**, access **Anyone**.
5. Copy the URL ending in `/exec` and set `BAYNZO_MAILER_URL` and
   `BAYNZO_MAILER_SECRET` as Pages secrets.

## Proving it works

Sign in to `/admin`, open the payment settings panel and press
**إرسال رسالة بريد تجريبية**. The endpoint `POST /api/admin/email-test` sends
one message to the administrator's address and returns the transport name, or
the provider's refusal. Nothing else needs to be touched.

If the `smtp` transport reports that it is unavailable in this runtime, switch
`EMAIL_DRIVER` to `apps_script` and use the Apps Script steps below: both send
through the same mailbox and only one of them has to work.

## How the codes behave

- Six digits, drawn with `crypto.getRandomValues`, valid 15 minutes.
- Single use: the row is deleted on success.
- Stored only as a keyed hash (`HMAC-SHA256` with `OTP_PEPPER`); a code written
  before the pepper existed still verifies, so nobody is stranded mid-signup.
- Five wrong attempts retire a code; a new one must be requested.
- Throttled per address (3 per 15 minutes), per address+IP (3 per 15 minutes)
  and per IP (10 per hour) through `email_code_requests`, and verification
  attempts are throttled per IP (30 per hour).
- `POST /api/auth/verification/resend` and `POST /api/auth/password-reset/request`
  answer identically whether or not the address exists, and signup answers
  identically for a new and an existing address: the mailbox owner gets a mail
  that explains what to do, and a stranger learns nothing.
- A failed send is reported as `503` with a retry hint, never as a silent
  success.

## Support channel

`baynzo.team@gmail.com` is also the support address merchants are pointed at,
alongside the in-app support form (`خدمة العملاء` in the dashboard). BAYNZO no
longer publishes a support WhatsApp number; a merchant's own WhatsApp number for
their customers is a separate setting and is untouched.

Outbound "your ticket has a reply" email is deliberately **not** wired: without
a mailbox the app can read, a merchant replying to such a message would land in
a human inbox and never in the support thread. The in-app thread is the
canonical record until inbound mail routing exists.
