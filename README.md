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

## Telegram
The Telegram bot is private to the platform administrator. It is used only for the platform administrator's account-recovery code. It does **not** receive customer orders and is not used to notify store owners. Configure `TELEGRAM_BOT_TOKEN` as a secret and `TELEGRAM_CHAT_ID` as the administrator's private chat ID.

## Setup
1. Create the D1 database and set its ID in `wrangler.toml`.
2. Apply the base schema:
   `npx wrangler d1 execute mashro3-db --remote --file=./schema.sql`
3. Apply the commerce and recovery migration **once**:
   `npx wrangler d1 execute mashro3-db --remote --file=./migrations/0003_commerce_and_recovery.sql`
   If this migration was already applied, do not run it again.
4. Apply the store-owner recovery migration **once**:
   `npx wrangler d1 execute mashro3-db --remote --file=./migrations/0004_owner_recovery.sql`
   If this migration was already applied, do not run it again.
5. Apply the subscription and plan limits migration **once**:
   `npx wrangler d1 execute mashro3-db --remote --file=./migrations/0005_subscriptions_and_plan_limits.sql`
   This migration is required before deploying the subscription release.
6. Configure Cloudflare Pages:
   - Build command: `npm run build`
   - Output directory: `public`
   - D1 binding: `DB`, connected to `mashro3-db`
7. Configure `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in Pages → Settings → Variables and Secrets. Keep tokens/passwords private.
8. Deploy, open `/admin`, and sign in using the configured platform-admin credentials.

For local development, copy `.dev.vars.example` to `.dev.vars` and provide local-only values. Never commit `.dev.vars` or production secrets.

## Important limitations before commercial launch
- No automated subscription billing or card processing.
- Store-owner recovery is manual: the platform admin generates a one-time code in `/admin` and shares it privately with the verified owner. The owner enters it on `/login` to set a new password. The code expires after 15 minutes and is single-use.
- Add CSRF protections, audit logs, privacy/terms, backups, monitoring and an independent security review before production use.


## Deployment previews
Non-production branches are deployed as Cloudflare Pages preview deployments; the `main` branch remains the production deployment.


## Customer support and renewals

- Merchants can open support tickets from their dashboard and continue the same conversation.
- Platform administrators can review tickets, reply, set priority and resolve them from the admin console.
- Subscription renewals are submitted with a transfer reference. A request is not approved merely because a merchant submits it; the administrator must verify receipt of payment.
- Telegram approval uses inline Accept / Reject buttons. Accepting a pending request renews the subscription for 30 days; repeated callbacks cannot extend the same request more than once.
- Support schema: apply migrations through `0009_renewal_requests.sql`.

## KHOFASH ADMIN iOS app

- The iOS wrapper is built with Capacitor and loads the live, authenticated admin console at `/admin`.
- The app does not add a second local password prompt. Server-side administrator authentication remains required for all privileged APIs.
- GitHub Actions builds an **unsigned** IPA artifact. It must be signed with an Apple distribution/development certificate and a matching provisioning profile before ordinary installation on an iPhone. A signed, installable IPA cannot be produced without the owner's Apple signing credentials.
- Build workflow: `.github/workflows/build-admin-ipa.yml`.

## Required Cloudflare Pages secrets for Telegram

Configure these secrets in the MASHRO3 Pages project before connecting the bot:
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID` (the administrator's private Telegram chat/user ID; private chat ID and sender ID must match)
- `TELEGRAM_WEBHOOK_SECRET` (1–256 characters: letters, numbers, underscore or hyphen)

After the secrets are configured, sign in to `/admin` and use **Connect Telegram approval bot**. This sets the webhook to `/api/telegram-webhook` and subscribes to callback queries.

- Platform administrators can create and disable separate support-agent accounts. Staff use `/support-agent` and can view/reply to support tickets only; they do not receive access to store, pricing, payment or subscription administration.
- Support-agent account schema: `migrations/0010_support_agents.sql`.
