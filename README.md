# MASHRO3 — Store Management Platform

English-language black-and-gold SaaS starter for Cloudflare Pages + Pages Functions + D1.

## Super Admin
Set the Cloudflare Pages environment variable `ADMIN_EMAIL` to the email address you will use for your own account. Register that account after deployment, then open `/admin`.

The Super Admin console supports:
- Creating store-owner accounts with a temporary password
- Assigning and changing plans: Free, Starter, Pro, Business
- Suspending and reactivating store accounts
- Permanently deleting a store and its owner account
- Editing public monthly prices, plan names, descriptions and visibility
- Viewing store counts, product counts and order counts

Only the account whose email matches `ADMIN_EMAIL` can access the admin API. Store owners cannot self-assign admin privileges.

## Setup
1. Create a D1 database:
   `npx wrangler d1 create mashro3-db`
2. Put its database ID into `wrangler.toml`, replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`.
3. Apply the schema:
   `npx wrangler d1 execute mashro3-db --remote --file=./schema.sql`
4. Install and build:
   `npm install`
   `npm run build`
5. Cloudflare Pages settings:
   - Build command: `npm run build`
   - Output directory: `public`
   - D1 binding name: `DB`
6. Set `ADMIN_EMAIL` in Pages → Settings → Variables and Secrets.
7. Optional Telegram variables: `TELEGRAM_BOT_TOKEN` (secret) and `TELEGRAM_CHAT_ID`.
8. Deploy and register your admin account.

## GitHub / Cloudflare
Create a separate GitHub repository named `mashro3-saas`, push the project contents, then connect that repository to a new Cloudflare Pages project.

## Important MVP limitations
- Plans are assigned manually; the public pricing page displays the monthly prices you set in `/admin`, but no automatic billing or card processing is included.
- Per-plan product/order limits and feature gating still need implementation before charging for subscriptions.
- Add rate limiting, email verification, password reset, CSRF protections, audit logs, privacy/terms, backups and an independent security review before production use.
- Checkout is cash-on-delivery / payment arranged directly with the store. Do not collect card data.
- Never commit `.dev.vars` or production secrets.

## Routes
`/` landing page · `/register` · `/login` · `/admin` Super Admin · `/dashboard` store owner · `/s/<slug>` public store.
