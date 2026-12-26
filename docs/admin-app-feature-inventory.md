# BAYNZO ADMIN native app: capability inventory

Every capability the current Windows/iOS admin app has, and where it stands in
the rebuild. Nothing on this list is being dropped: items marked **pending** are
still being ported, and the old UI stays in the tree until the last one is done.

Legend: **done** = rebuilt on the new design system, **pending** = not ported yet.

## Shell and session
| Capability | Status |
| --- | --- |
| Sign in with admin email and password, remember this device | done |
| Send a recovery code to the admin Telegram chat | done |
| Recover admin credentials with the Telegram code (new email + password) | done |
| Device PIN lock on return to the app (4/6/8 digits) | done (verify + lock) |
| PIN recovery with admin credentials | done |
| Change language (Arabic / English) with RTL | done |
| Sign out | done |
| Six brand themes | done |
| Emblem next to the app name | done |
| Panel transparency control | done |
| Background effects: rain, bats, lightning, speeds, reduce motion, performance saver, custom background file | done |
| Check for updates, download, verify, install, report the last result | done |
| Notification toast for new platform activity | done |

## Overview
| Capability | Status |
| --- | --- |
| Customer, plan, support and revenue summary tiles | done |
| Quick actions | done |
| Stores needing follow-up (open tickets) | done |
| Latest activity | done |
| Customer account list with per-store detail (orders, products, invoices, devices, tickets, timeline) | done |
| Free-tier seat cap (20 merchants) | done |

## Customer accounts
| Capability | Status |
| --- | --- |
| Full account detail: owner, phone, slug, status, plan, price, dates, counts | done |
| Edit subscription term and dates | done |
| Suspend / ban with reason and duration | done |
| Unban | done |
| Archive with records preserved | done |
| Restore any stopped account | done |
| Device list, block and unblock a device | done |
| Login history | pending (device rows carry last-seen; no separate login log) |
| Unified customer timeline | done |

## Chats
| Capability | Status |
| --- | --- |
| Conversation list with needs-human, pinned, muted | done (read) |
| Live conversation with polling, reply, close | done |
| Pin / mute / archive a conversation | done |
| Block and unblock a conversation | done |
| Move conversation to the recycle bin and restore it | done |
| Reactions on messages | done |
| Admin-initiated conversations | done |
| Website visitor chats | done (visitor name, email, needs-human flag, same thread view) |
| Voice and video support calls (WebRTC) | done |
| Chat availability, voice and video switches | done |

## Requests and payments
| Capability | Status |
| --- | --- |
| Plan change requests with approve / reject | done |
| Renewal requests with approve / reject | done |
| Payment review with verify / reject | done |
| Create a test payment request | done |

## Alerts
| Capability | Status |
| --- | --- |
| Activity feed with filters | done |
| System health check of admin services | not applicable: the current admin API has no health endpoint; the old app only ran installer diagnostics, which the updater covers |

## Finance
| Capability | Status |
| --- | --- |
| Revenue, expenses, profit, margin | done |
| Monthly ledger with comparisons | done |
| Recorded entries | done |
| Record an expense | done |

## Support team
| Capability | Status |
| --- | --- |
| Ticket queue, resolve, block | done |
| SLA breach list | done |
| Support agents list | done |
| Add a support agent, activate / deactivate | done (create + activate) |
| Approval requests with a decision reason | pending (approve/reject without reason) |
| Unified audit log | done |

## Stopped accounts (new)
| Capability | Status |
| --- | --- |
| One list of suspended, paused and archived accounts with the reason and who stopped it | done |
| Restore from any stop state | done |
| Ban appeals with accept | done |
| Archived account record with preserved counts | done |

## Automation
| Capability | Status |
| --- | --- |
| Health summary: MRR, expiring, churn risk, high risk | done |
| Automation rules with switches | done |
| Customers at risk table | done |
| Automation event log | done |
| Support response SLA table | done |

## AI assistant
| Capability | Status |
| --- | --- |
| Conversation with usage counter | done |

## Acquisition
| Capability | Status |
| --- | --- |
| Visitors, signup views, clicks, signups, conversion | done |
| Daily summary | done |
| Traffic sources | done |
| Top pages | done |

## Plans, coupons and platform settings
| Capability | Status |
| --- | --- |
| Plan matrix with one-time prices and feature sets | done (read) |
| Edit plans, prices, limits, feature matrix | done (name, one-time price, active state, and the full four-plan payload the server requires) |
| Coupons: create a code, cap its uses, see used/reserved, switch it off | done |
| Service status and customer-facing maintenance message | done |
| Telegram bot connect, verify, webhook, disconnect | done |
| Seasonal site decoration panel with preview and scheduling | done |
| Support WhatsApp number | done |
| Main customer website link | done |
| Sound feedback sliders and custom sounds | done |
| Per-customer signed-in devices with block and unblock | done |
| Customer login history | pending (devices carry last-seen; no separate login log) |
| Customer timeline: orders, support, invoices, feedback, notifications | done |
| Start a conversation with a merchant from chats | done |
| Backdrop effects panel: rain, bats, lightning, scenes, speeds, reduced motion | done |
| Custom backdrop image picker with the 25 MB limit | done |
| Emblem picker | done |
