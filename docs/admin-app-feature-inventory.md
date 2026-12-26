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
| Recover admin credentials with the Telegram code (new email + password) | pending |
| Device PIN lock on return to the app (4/6/8 digits) | done (verify + lock) |
| PIN recovery with admin credentials | pending |
| Change language (Arabic / English) with RTL | done |
| Sign out | done |
| Six brand themes | done |
| Emblem next to the app name | pending |
| Panel transparency control | pending |
| Background effects: rain, bats, lightning, speeds, reduce motion, performance saver, custom background file | pending |
| Check for updates, download, verify, install, report the last result | done |
| Notification toast for new platform activity | pending |

## Overview
| Capability | Status |
| --- | --- |
| Customer, plan, support and revenue summary tiles | done |
| Quick actions | pending |
| Stores needing follow-up (open tickets) | done |
| Latest activity | done |
| Customer account list with per-store detail (orders, products, invoices, devices, tickets, timeline) | pending |
| Free-tier seat cap (20 merchants) | done |

## Customer accounts
| Capability | Status |
| --- | --- |
| Full account detail: owner, phone, slug, status, plan, price, dates, counts | pending |
| Edit subscription term and dates | pending |
| Suspend / ban with reason and duration | pending |
| Unban | pending |
| Archive with records preserved | pending |
| Restore any stopped account | done |
| Device list, block and unblock a device | pending |
| Login history | pending |
| Unified customer timeline | pending |

## Chats
| Capability | Status |
| --- | --- |
| Conversation list with needs-human, pinned, muted | done (read) |
| Live conversation with polling, reply, close | done |
| Pin / mute / archive a conversation | pending |
| Block and unblock a conversation | pending |
| Move conversation to the recycle bin and restore it | pending |
| Reactions on messages | pending |
| Admin-initiated conversations | pending |
| Website visitor chats | pending |
| Voice and video support calls (WebRTC) | pending |
| Chat availability, voice and video switches | done |

## Requests and payments
| Capability | Status |
| --- | --- |
| Plan change requests with approve / reject | done |
| Renewal requests with approve / reject | done |
| Payment review with verify / reject | done |
| Create a test payment request | pending |

## Alerts
| Capability | Status |
| --- | --- |
| Activity feed with filters | done |
| System health check of admin services | pending |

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
| Add a support agent, activate / deactivate | pending |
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
| Support response SLA table | pending |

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
| Edit plans, prices, limits, feature matrix | pending |
| Coupons | pending |
| Service status and customer-facing maintenance message | pending |
| Telegram bot connect, verify, webhook, disconnect | pending |
| Seasonal site decoration panel with preview and scheduling | pending (switch only) |
| Support WhatsApp number | pending |
| Main customer website link | pending |
| Sound feedback sliders and custom sounds | pending |
| Signed-in devices and login history in settings | done (devices) / pending (history) |
