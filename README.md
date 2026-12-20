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
5. Apply the subscription and plan limits migration **once**:\n   `npx wrangler d1 execute mashro3-db --remote --file=./migrations/0005_subscriptions_and_plan_limits.sql`\n   This migration is required before deploying the subscription release.\n6. Configure Cloudflare Pages:
   - Build command: `npm run build`
   - Output directory: `public`
   - D1 binding: `DB`, connected to `mashro3-db`
6. Configure `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in Pages → Settings → Variables and Secrets. Keep tokens/passwords private.
7. Deploy, open `/admin`, and sign in using the configured platform-admin credentials.

For local development, copy `.dev.vars.example` to `.dev.vars` and provide local-only values. Never commit `.dev.vars` or production secrets.

## Important limitations before commercial launch
- No automated subscription billing or card processing.
- No automated subscription billing or card processing.
- Store-owner recovery is manual: the platform admin generates a one-time code in `/admin` and shares it privately with the verified owner. The owner enters it on `/login` to set a new password. The code expires after 15 minutes and is single-use.
- Add CSRF protections, audit logs, privacy/terms, backups, monitoring and an independent security review before production use.


## Deployment previews
Non-production branches are deployed as Cloudflare Pages preview deployments; the `main` branch remains the production deployment.
