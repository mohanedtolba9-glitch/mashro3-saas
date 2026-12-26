# MASHRO3 — Store Management Platform

Black-and-gold SaaS storefront and store-management platform built with Cloudflare Pages, Pages Functions and D1.

## Platform admin
The platform administrator is a separate account stored in D1. On first setup, configure both `ADMIN_EMAIL` and `ADMIN_PASSWORD` as Cloudflare Pages secrets/variables; the first admin authentication or recovery request bootstraps the account into `admin_accounts`. Then sign in at `/admin`.

The admin console supports store-owner creation, plan assignment, store suspension/reactivation, store removal and public plan-price editing. Store subscriptions run for 30 days, followed by a five-day grace period. The platform admin can renew a store for another 30 days or change its plan. Product and monthly-order quotas are enforced by the API. Payments are not charged automatically.

## Store-owner dashboard
Each store owner signs in at `/login` and manages their own products, store details, WhatsApp number, payment instructions, delivery fee and orders at `/dashboard`. The dashboard API scopes products and orders to the authenticated owner's store.

## Customer storefront and checkout
Each active store is available at `/s/<slug>`. Customers can browse products, add items to a cart, set quantities, and submit an order with their name, primary phone, optional secondary phone, governorate, district and detailed address. Location sharing is optional and requires the customer's browser permission.

Checkout supports cash on delivery or arranging a transfer directly with the store through the store owner's WhatsApp number. No card details or payment gateway are collected. Orders are stored in D1 and appear in that store owner's dashboard only.

## Merchant accounts and email

- Every merchant account is a real email address. A six-digit code sent to that inbox confirms a new account, and the same kind of code recovers a forgotten password.
- One identity sends all BAYNZO mail: `BAYNZO <baynzo.team@gmail.com>`, with `Reply-To` set to the same mailbox. The transport (`smtp`, `apps_script`, `brevo`, `sendgrid`) is configuration; see `docs/BAYNZO_EMAIL_SETUP.md`.
- Codes are six digits, valid 15 minutes, single use, stored as a keyed hash, and throttled per address and per IP. Endpoints that issue a code answer identically whether or not an address is registered.
- Accounts created before email verification existed are marked verified by migration `0044`, so no merchant is stranded or asked to confirm a mailbox they already use.

## Support channel

Support is the mailbox `baynzo.team@gmail.com` plus the in-app support form in the merchant dashboard. BAYNZO does not publish a support WhatsApp number; a merchant's own WhatsApp number for their customers is a separate store setting and is unchanged.

## Telegram
The Telegram bot is used for private platform-administrator workflows: account recovery, renewal review and paid-plan approval notifications. It does **not** receive customer orders. Configure `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `TELEGRAM_WEBHOOK_SECRET` as Cloudflare Pages secrets; never commit their values.

## Setup
For a new database, apply the schema and one-time migrations in order. Do not rerun an `ALTER TABLE` migration that has already been applied:

1. Create the D1 database and set its ID in `wrangler.toml`.
2. Apply `schema.sql`.
3. Apply migrations `0002_admin_security.sql`, `0003_commerce_and_recovery.sql`, `0004_owner_recovery.sql`, `0005_subscriptions_and_plan_limits.sql`, `0006_account_monthly_pricing.sql` and `0007_payment_settings_and_themes.sql`, in that order.
4. Configure Cloudflare Pages with build command `npm run build`, output directory `public`, and D1 binding `DB` connected to `mashro3-db`.
5. Configure `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `TELEGRAM_WEBHOOK_SECRET` in Pages → Settings → Variables and Secrets. Keep all credentials private.
6. Deploy the `main` branch. The production workflow applies the later support, renewal and plan-payment migrations (`0008`–`0012)); the schema-ensure step also maintains the platform settings, admin-device and related support tables.
7. Open `/admin` and sign in using the configured platform-admin credentials. Connect the Telegram bot from the admin console.

For an existing production database, do not repeat the one-time setup migrations. Let the production deployment workflow apply its managed migrations.

For local development, copy `.dev.vars.example` to `.dev.vars` and provide local-only values. Never commit `.dev.vars` or production secrets.

## Important limitations before commercial launch
- No automated subscription billing or card processing.
- Merchant accounts are identified by a real email address: signup, sign-in and password recovery use a six-digit code mailed to that inbox. The platform admin can still generate a one-time recovery code in `/admin` as a fallback for a merchant who has lost the mailbox. See `docs/BAYNZO_EMAIL_SETUP.md` for the sending identity, the transports and the one owner step that turns delivery on.
- Before a commercial launch, complete an independent security review and verify CSRF protections, audit-log coverage, privacy/terms, database backups and monitoring. Passing automated smoke tests is not a substitute for these checks.


## Deployment previews
Non-production branches are deployed as Cloudflare Pages preview deployments; the `main` branch remains the production deployment.


## Customer support and renewals

- Merchants can open support tickets from their dashboard and continue the same conversation.
- Platform administrators can review tickets, reply, set priority and resolve them from the admin console.
- Subscription renewals are submitted with a transfer reference. A request is not approved merely because a merchant submits it; the administrator must verify receipt of payment.
- Telegram approval uses inline Accept / Reject buttons. Accepting a pending request renews the subscription for 30 days; repeated callbacks cannot extend the same request more than once.
- Support, renewal, support-agent, plan-change and payment-intent schema is managed by the production workflow through migrations `0008`–`0012`.

## KHOFASH ADMIN native apps

- The Flutter app loads the live administrator console at `/admin`; server-side administrator authentication remains required for privileged APIs.
- The app checks the published update manifest and can direct users to the relevant update/release destination. iOS distribution still requires Apple signing and an appropriate distribution method.
- GitHub Actions builds a Windows x64 app artifact. A tagged `v*` release packages the Windows build for the update flow.
- The iOS workflow produces an **unsigned** IPA only when manually dispatched or for a version tag. It must be signed with an Apple certificate and matching provisioning profile before normal installation; the repository workflow cannot create a signed installable app without the owner's Apple signing credentials.
- Main build workflow: `.github/workflows/build-native-admin.yml`.

## Required Cloudflare Pages secrets for Telegram

Configure these secrets in the MASHRO3 Pages project before connecting the bot:
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID` (the administrator's private Telegram chat/user ID; private chat ID and sender ID must match)
- `TELEGRAM_WEBHOOK_SECRET` (1–256 characters: letters, numbers, underscore or hyphen)

After the secrets are configured, sign in to `/admin` and use **Connect Telegram approval bot**. This sets the webhook to `/api/telegram-webhook` and subscribes to callback queries.

- Platform administrators can create and disable separate support-agent accounts. Staff use `/support-agent` and can view/reply to support tickets only; they do not receive access to store, pricing, payment or subscription administration.
- Support-agent account schema: `migrations/0010_support_agents.sql`.
