## What this is

A rebuild of the BAYNZO ADMIN native app's UI layer on one design system. The product, the brand, the six themes, the dark backdrop, the app icon, the updater and the Arabic voice of the copy are unchanged; the presentation is new and consistent, and every screen is built from the same tokens instead of ad-hoc numbers.

The old UI is gone from `lib/` (kept as `docs/legacy-admin-main.dart.txt` while the last capabilities are ported). Nothing is merged: Cloudflare Pages builds `main` on push, so this PR waits for an explicit go-ahead.

## The design system

`native-app/lib/ui/`
- `tokens.dart`: one spacing scale (4/8/12/16/24/32), one type scale, one radius set, fixed control heights, breakpoints.
- `brand.dart`: the six existing presets as a `ThemeExtension`, with derived panel, hairline and accent-soft colours.
- `theme.dart`: every Material component configured once (buttons, inputs, cards, dialogs, chips, switches, nav, snackbars, tooltips, progress).
- `components.dart`: page scaffold and header, section header, the one card style, stat tiles and a responsive grid, empty/loading/error states, status pills, detail rows, a scrollable aligned table, a destructive confirm dialog that states the consequence, and a meta row that keeps each fragment in its own text direction.

## Language

`native-app/lib/i18n/` is a real string table: every key has a complete Arabic value and a complete English value, and no screen renders a literal string. Direction is set once at the root. Dates use one unambiguous shape per language (`20/12/2026` in Arabic, `20 December 2026` in English) so a mixed row cannot reorder the numbers.

Fonts are bundled (Noto Sans Arabic at five weights, Arabic and Latin in one family). The old app depended on whatever font Windows picked, which is why Arabic bold headings and currency marks rendered as boxes.

## Screens

Overview, Customer accounts (new dedicated section with the full account detail and actions), Chats with a live conversation pane, Requests, Alerts, Finance, Support team, Stopped accounts (new), Automation, AI assistant, Acquisition, Settings.

## Before / after

| Screen | Before | After |
| --- | --- | --- |
| Finance | ![before](docs/admin-app-preview/before-finance.png) | ![after](docs/admin-app-preview/after-finance.png) |
| Settings | ![before](docs/admin-app-preview/before-settings.png) | ![after](docs/admin-app-preview/after-settings.png) |
| Chats | ![before](docs/admin-app-preview/before-chats.png) | ![after](docs/admin-app-preview/after-chats.png) |

What changed on those three, concretely: metric cards of different widths with one stranded on its own row became an even grid; three heading sizes on one screen became one; unlabeled progress bars became labelled rows with values; the theme-preset card no longer overflows by 14px; the site preview no longer sits in a fixed box that gets cut off; the chat list and conversation are two panes instead of a dialog.

## Verification

- `flutter analyze`: clean.
- `flutter test`: 11 tests pass.
- `test/design_preview_new.dart` renders every section against fixture data in Arabic and English at 1280x720, at 900x620 and at 560x720, and the images are inspected, not just generated. It also reports layout overflows, which is how the old settings overflow was found.
- The Windows release workflow is dispatched on this branch (build + unit tests + updater end-to-end) — result recorded in the PR conversation.

## Capability inventory

`docs/admin-app-feature-inventory.md` lists every capability of the old app with its status. **Still pending and being ported before this merges:** seasonal site panel with preview and scheduling, coupons, visitor chats and admin-initiated conversations, message reactions, the recycle bin for conversations and messages, per-customer device blocking and login history, the automation SLA table, the quick-actions row, and the customer website link and support WhatsApp fields in settings. The old UI stays in the tree until the list is empty.

## Not touched

Production data, DEZL Store, the website's own UI, the API, migrations, the update manifest and the release pin. No merge, no deploy.
