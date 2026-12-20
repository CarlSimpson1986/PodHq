# PodHQ — Build Roadmap & Data Reference

Staged build order from the original project brief. Guide the user through each
stage step by step — explain what's about to be built and why, ask before
proceeding on anything that could go multiple ways, confirm each stage works
before moving to the next. Don't jump ahead to a later stage unprompted.

> Full session-by-session build history lives in `ROADMAP_HISTORY.md`
> (not auto-loaded) — this file is just the condensed stage index + live
> reference tables. See CLAUDE.md's "Session handoff" section for the
> full write-up/update convention.

## Stage index

Full detail in `ROADMAP_HISTORY.md`.

1. **Scaffold** — Next.js/Tailwind/Supabase/PWA config. Done.
2. **Auth** — login/MFA/lockout/magic-link. Done.
3. **DB helpers** — Supabase server client, typed queries. Done.
4. **Dashboard** (`/dashboard`) — admin all-gyms + owner single-gym, stat cards, ARPM, 12mo trend. Done.
5. **Revenue** (`/revenue`) — presets, category charts, top products/customers, month drill-down (27). Done.
6. **Members** (`/members`) — active/at-risk/top attenders, LTV methodology + top-20. Done.
7. **Outgoings/P&L** (`/outgoings`) — fixed categories w/ carry-forward, admin consolidated view, other income (16). Done.
8. **Marketing** (`/marketing`) — CSV upload → `ad_spend`, CPC/CPL/LTV-CAC, per-gym Brevo sync (23). Done.
9. **Admin** (`/admin`) — user list, one-time-password owner creation, deactivate/delete (14). Done.
10. **Owner restrictions** — gym-scoping audit, all routes/pages. No gaps found (2026-08-02).
11. **PWA** — descoped 2026-08-06 to podhq-client; `next-pwa` removed.
12. **Deploy** — live at podhq.vercel.app. Done.
13. **Admin PDF export** — per-gym P&L PDF. Done.
14. **Permanent account deletion** (admin) — type-to-confirm, audit-logged. Live.
15. **Pods backend** (`/pods`) — manual booking, per-gym capacity/hours. RPC verified; UI click-tested live 2026-08-22 (see Stage 19).
16. **Other income** — `gym_other_income`, feeds P&L + Revenue combined card, kept out of GymFlow Revenue.
17. **Staff refunds** — Stripe refund API, ledger corrected via `charge.refunded` webhook. Verified live 2026-08-14.
18. **`/pods`→"App unlocks"** — live app door-unlock log, 15s polling.
19. **Member profiles + Calendar** — `/pods/members/[id]`, `/pods/calendar`. Verified live 2026-08-22.
20. **Light theme** — content area dark→light w/ WCAG fixes; sidebar reverted to black same day.
21. **Staff sell/comp + card-on-file + catalog** (`/setup`) — embedded Checkout, `catalog_items`.
22. **OWASP audit** — IDOR, Stripe idempotency, TOCTOU, atomic rate limiter, dep patches.
23. **Brevo + Resend config** (`/setup`, admin) — encrypted per-gym keys. Applied & verified 2026-08-16.
24. **Health check + tests** — `/api/health`, Vitest added, `resolveGym` duplication consolidated.
25. **Calendar redesign + gold-to-sidebar-only** — full/partial/empty slot states + waitlist count.
26. **Shared Auth Site-URL bug** — callback allowlist. Fixed.
27. **Revenue month drill-down** (`/revenue`) — GymFlow-style date-range dropdown. Verified live 2026-08-22.
28. **Setup gym pickers merged** — plus missing `SECRET_ENCRYPTION_KEY` fixed.
29. **Stripe Connect — Hove pilot** — per-gym Connect accounts, direct charges. Verified live end-to-end 2026-08-20.
30-33. **Hove setup** — pricing, hours, combo memberships, Founding flag. Live.
34. **Promo codes** — gym-scoped, atomic `redeem_promo_code()` RPC. Live 2026-08-22.
35. **`members` wiped** — 24 QA rows, 2026-08-22.
36. **`cancel_booking()` 3hr window** (`0046`) — reverted by `0064`, restored by `0115`.
37. **Chat Questions + Help FAQ** (`/chat-questions`, `0063`). Live.
38. **Cross-gym PAYG booking + Access-log fix** — PAYG members can book/waitlist anywhere; fixed Access log's home-gym-only filter.
39. **Cross-gym booking for members** (`0064`) — `create_booking()`/`cancel_booking()` spend/refund a network top-up for subscribers. Live.
40. **Network credit scoped to gym packs; chat hardened** (`0065`) — PT/Recovery excluded via `network_eligible`. Both LLM chats got injection resistance.
41. **"Find a Professional" directory** (`/professionals`, `0066`) — admin PT profile CRUD + inquiries list, feeding podhq-client. Live.
42-53. **Pod Coach training features** (`0067`-`0076`, `0082`-`0083`) — templates, habits, formats, weigh-ins, cardio. Live.
54. **Full security audit, both repos** (`0077`) — 2 parallel audits; one real gap found (missing RLS), fixed same day.
55. **Pod Assist** (`0078`) — owner/admin AI chat agent (tool-calling only), marketing-playbook tool, digest cron. Live.
56. **Standalone Stripe + Stripe-fed Revenue** (`0084`) — per-gym key on `/setup`; webhook writes purchases into `Revenue`. Live.
57. **Booking credit double-spend race fixed** (`0086`) — per-member advisory lock. Plus refund/account/publishable-key fixes (`0087`).
58. **Exercise video library (75)** — 22 new exercises.
59. **Workout "why" explainability** (`0088`) — `weight_change_reason`. Live.
60. **Exercise-avoid memory + readiness check** (`0089`-`0090`) — persistent "never suggest again," self-reported readiness. Live.
61. **podhq-client pre-launch audit** (`0091`-`0092`) — emergency detection, waitlist/webhook/voucher/booking fixes, eval suite 11/11.
62. **Rest/session timers** (`0093`) — rest + unlock-tied session timers, duration feedback. Email rebrand, Android geofix.
63. **Decline-detection** (`0094`, podhq-client) — e1RM+RPE trend flags a declining lift. Live.
64. **PDK auto-link on first unlock** (`src/lib/pdk.ts`) — holder matched by email or created, added to Booking Access. Live.
65. **Staff "Delete member"** (`0096`-`0097`, `0104`) — cascade + auth user delete, gym-scoped, audited. PDK holder not removed.
66. **Attendance** (`/door-traffic`; `0102`-`0103`) — Kisi + PDK entries cached monthly in `door_entries`, charts per gym.
67. **Exercise video bulk replace** (`/exercise-videos`) — multi-file upload matched by filename. 2026-10-03.
68. **PDK live at Hove + two-door unlock** (`0105`) — main/gym/recovery doors; "Open main door" + "Open <room> door". #69.
69. **App lead nurture via Brevo** (`0106`) — consenting signups → gym Brevo list; purchase removes. #70.
70. **Hove PDK unlock + booking-length access** (`0107`-`0108`) — Booking Access group + rule; cron drops members 5 min post-slot. #71.
71. **Stable paging order** — paged Revenue/attendance loops `.order("id")`; blank `sold_to` skipped. #72.
72. **Croydon added** — PDK, app-only, owner Sahir. Rooms `0110`; "opening soon" mode. #73.
73. **Challenges Phase 1** (`/challenges`, `0109`) — official session challenges; members join in podhq-client's new `/community`. #74.
74. **Founding price per item + combo packs + Croydon catalog** (`0111`) — Setup "Founding" column; combo credits. Croydon: code `CROYDON20`. #75, #94.
75. **Croydon PDK + GPS** (`0112`) — IDs via PDK API, 3 doors opened via app code path, 300 m geofence. #76.
76. **Early access** (`0113`) — staff tick on member profile lets one member book at an opening-soon gym (Sahir, Croydon). Calendar "View profile" link. #77.
77. **Hove per-room PDK groups** (`0114`) — rooms name their group (Gym Access / Recovery Access); default stays Booking Access. #78.
78. **Pod Coach trial tags** (`/trials`) — derived pending/active/expired/converted, dashboard cards, daily Brevo attribute sync. #79.
79. **Launch-readiness audit** (`0115`-`0116`) — races pass; 3hr refund restored. #80.
80. **Unlock step timings + 5-min waitlist cron** (`0117`) — `timings_ms`. #81.
81. **Track any workout + calisthenics** (`0118`) — home/elsewhere sessions, 50 new exercises, trial onboarding (podhq-client). #82.
82. **Exercise levels + choose harder** (`0119`) — beginners skip risky moves; opt in. #83.
83. **Trial messages + 20% first-month offer** (podhq-client) — daily through the trial; offer for 7 days after. #84.
84. **Croydon per-room PDK groups + Gym Door ID** (`0121`-`0122`) — Gym Access / Recovery Access; Gym Door has a new PDK ID. #85.
85. **Grant recovery credits + 30-min calendar rows** — #86.
86. **Rewards visit card** (`0120`/`0124`): 10 visits = 1 free credit. #87.
87. **Gym choice carries across pages + trusted devices** (`0125`): `getInitialGym` cookie; `requireMfaCode` guards keys/refunds/accounts. #88.
88. **Croydon sales live** — `APP_ONLY_GYMS` (both repos): Connect sales recorded by webhook. #89.
89. **Members for Croydon** — app purchases + door visits, live. #90.
90. **Pod Assist member counts** — paying members per gym + door system; Hackney/Crewe = Kisi, separate org. #91.
91. **App update notices** (`0126`) — Admin queues a push; client cron sends. iPhone needs app 1.3.0. #92, #98.
92. **PT packs only for PTs** (`0128`) — `is_trainer` mark, `trainer_only` packs. #95.
93. **Croydon auto-opens 21 Dec + app lock question** — #96.
94. **Door help + staff open door** (`/pods/open-door/[id]`) — reasons, help email, PDK links self-repair. Live. #97.
95. **Croydon prices, 24h, off-peak** (`0129`-`0130`) — `off_peak_hours`, `pod_offpeak` credit. #99.

## Database schema

Two tables pre-date this project and were never created by our migrations —
they came already populated from GymFlow (`Revenue`, `attendance`). Everything
else was created via migrations in `supabase/migrations/` — that folder is the
source of truth for exact DDL; the notes below are a reference summary, not a
substitute for reading a migration file when precision matters.

**Shared with `podhq-client`:** separate repo/deploy, same Supabase project —
its migrations (`0009_pod_booking.sql` onward: `members`, `credits`,
`bookings`, `gym_kisi_mapping`, `pod_access_events`, `memberships`,
`gift_vouchers`, etc.) live in this repo's `supabase/migrations/` folder. A
change to this shared DB needs noting on both sides — see its ROADMAP.md too.

**`Revenue`** (capital R — quote in SQL: `public."Revenue"`)

| Column | Type | Notes |
|---|---|---|
| id | int8 | PK |
| gym | text | must match the gym list below exactly |
| date | timestamptz | transaction timestamp |
| item | text | product/service name |
| quantity_sold | int4 | |
| amount_inc_tax | numeric | revenue inc. tax, GBP |
| category | text | `MEMBERSHIP` or `CREDIT_PACK` — UI labels these "Memberships" / "PAYG / Packs" |
| sold_to | text | customer name — canonical from GymFlow, safe to use as a dedup key (see Data pipeline below) |
| report_month | text | `yyyy-MM` |
| created_at | timestamptz | |

**`attendance`** (lowercase)

| Column | Type | Notes |
|---|---|---|
| id | int8 | PK |
| gym | text | |
| user_member_id | uuid | GymFlow member ID |
| first_name / last_name | text | |
| attendance | int4 | visit count for the report month |
| last_attended | timestamptz | |
| report_month | text | `yyyy-MM` |
| created_at | timestamptz | |

**`ad_spend`** (app-managed) — `gym`, `week_starting` (date, Monday of the week), `spend_gbp`, `clicks`, `leads`, `uploaded_by`, `created_at`. CPC/CPL derived at query time, never stored.

**`users_gyms`** (app-managed) — maps `user_id` to `gym` (must match `Revenue.gym` exactly) and `role`. `role='admin'` has `gym = NULL` and bypasses gym filtering server-side; `role='owner'` has exactly one gym.

**Exact gym name strings** (verbatim in `gym` columns, RLS policies, user assignments; source of truth `GYM_NAMES` in `src/lib/data/types.ts`, mirrored in podhq-client `src/lib/gym.ts` and the UiPath project): Aylesbury Berryfields · Basingstoke · Berkhamsted · Crewe · Croydon · Fairford Leys · Hackney · Hove · Kingston upon Thames · Milton Keynes · Oxford East.

## Auth pattern in server-side code

**Verify the session once (`getUser()`), then query via `createAdminClient()`
— never rely on RLS through the session client as the authorization check.**
RLS is defense-in-depth only (2026-07-26: a token-refresh gap made
`getGymScope` silently return nothing for a real admin). Match `src/lib/data/`.

## Data pipeline

**Supabase/PostgREST silently truncates any request at 1000 rows** (no
error). One all-gym `Revenue` month is already ~926 rows, so **every raw-row
fetch against `Revenue`/`attendance` must page with `.range()` ordered by
`id` until a partial page comes back** (pattern in `src/lib/data/dashboard.ts`
/ `revenue.ts`). `count: "exact", head: true` queries are unaffected.

All `Revenue`/`attendance` data is pulled directly from GymFlow and cleaned by
UiPath automation — nothing is manually typed. Two consequences:

- **The pipeline only ever backfills the prior completed month, never the
  current one.** Any date range or month picker must default to **last
  calendar month**, not the current one — "this month" reads as empty/zero by
  design, not a gap to work around or a bug to chase.
- **`sold_to` is a canonical, consistent customer identifier**, not free text
  prone to name-variant duplication ("John Smith" vs "J Smith"). Safe to use
  as a dedup/grouping key — used for the dashboard's per-gym ARPM (paying
  customers = distinct `sold_to`, across both `MEMBERSHIP` and `CREDIT_PACK`
  categories) and Member Insights' LTV calculations, which key on unique
  `sold_to` too.

**`Revenue` and `attendance` measure genuinely different things and must stay
separate metrics — don't unify them even where one is more complete than the
other.** `Revenue`/`sold_to` = who paid (financial engagement). `attendance` =
who actually showed up and how many times — visit *frequency*, and the gap
between paying and attending (pays but doesn't come in, or vice versa) is
itself a real signal (engagement drop / churn risk) that revenue data can't
see. Use `Revenue` for financial metrics (ARPM, revenue totals), `attendance`
for engagement/usage metrics (active members, at-risk members in Stage 6).

**Known, still-open gap:** Hackney and Crewe have had zero `attendance` rows
for some months despite real `Revenue` — cause unknown, an upstream
pipeline question, not fixable by changing queries.
Pages that aggregate attendance surface which gyms are missing data rather
than silently producing a misleadingly low aggregate. (A similar Aylesbury
Berryfields `Revenue` gap **was** resolved 2026-07-28 — upstream re-run,
confirmed not app-caused. Full notes in `ROADMAP_HISTORY.md`.)

**Door access:** PDK at Fairford Leys, Hove and Croydon, Kisi elsewhere;
entries cached in `door_entries` (Stage 66).

## Feature specs — key fixed lists

Full original pre-build specs (Stages 5-9) are in `ROADMAP_HISTORY.md`.
Kept here — fixed lists a new feature must stay consistent with:

**Outgoings categories** (fixed, no free text, keeps figures cross-gym
comparable): Rent/Lease, Staff Wages, Utilities, Insurance, Equipment,
Software/Subscriptions, Cleaning, Card/Merchant Fees, Other. Excludes
**Marketing** — captured via `ad_spend` instead, to avoid double-entry.

**Out of scope for v1**: churn rate, automated ad-spend ingestion,
multi-language, gym-to-gym owner comparisons.

**Non-functional**: <2s dashboard load, WCAG 2.1 AA, data-table
alternative per chart, GBP (2dp, thousands separator).
