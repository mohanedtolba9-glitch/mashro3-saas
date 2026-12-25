# BAYNZO email and quick-login setup

The app supports email verification for new accounts and email password resets once the Gmail gateway is configured. Existing accounts remain usable. Customer quick login uses a six-digit PIN verified on the server and tied to one device; the browser does not store the account password or PIN.

## Gmail sender setup

1. Sign in to Google as baynzo.team@gmail.com.
2. Open https://script.google.com/ and create a project named BAYNZO Mailer.
3. Copy the contents of scripts/google-apps-script-mailer.gs into the Apps Script editor.
4. In Project Settings → Script Properties, add BAYNZO_MAILER_SECRET with a new random value of at least 32 characters. Keep it private.
5. Select Deploy → New deployment → Web app.
6. Choose Execute as: Me and Who has access: Anyone. The web app checks the shared secret on every request.
7. Deploy, approve Gmail permissions, and copy the Web App URL ending in /exec.

## Cloudflare configuration

In Cloudflare Dashboard → Workers & Pages → mashro3-saas → Settings → Variables and Secrets, add these as encrypted production secrets:

- BAYNZO_MAILER_URL: the Apps Script Web App URL ending in /exec.
- BAYNZO_MAILER_SECRET: exactly the same value configured in Script Properties.

Save and redeploy the latest production deployment. Never add either value to public source files or GitHub commits.

## Behavior

- New accounts receive a six-digit verification code that expires after 15 minutes. They get a session only after successful verification.
- Existing accounts are not forced to verify again.
- Password reset codes are emailed, expire after 15 minutes, are single-use, and allow five attempts. A successful reset revokes active sessions and quick PINs.
- Customer quick PINs are six digits, stored as salted PBKDF2 records on the server, tied to the current device, expire after 30 days, and lock for 15 minutes after five failed attempts.
- The browser stores only the customer's email address for convenience.

Google Apps Script and Gmail have usage quotas. This is suitable for a small launch but is not a guaranteed high-volume transactional email service.
