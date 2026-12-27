# Gymery — Build Roadmap (Phase 0 → Phase 9)

Source of truth: [CLAUDE.md](../CLAUDE.md). Design: **Deep Plum** (`#35063E` primary, 3D tactile buttons, status as icon + text), owner app follows the `design-refs/ref-1` layout (light), member card page follows refs 2–4 in dark mode with plum instead of lime.

We work one phase at a time. Each phase ends with: typecheck + lint pass, test at 360px in **EN and UR (RTL)**, a small commit per feature, and your approval before the next phase.

Every phase also has a **Your steps** list: the things only you can do (dashboard clicks, SQL, keys, commands, testing, git). Claude never commits or pushes; you run the git commands at the end of each phase.

| #   | Phase                          | Main output                                           |
| --- | ------------------------------ | ----------------------------------------------------- |
| 0   | Project setup                  | Repo, Vite app, tooling, tokens, i18n, PWA            |
| 1   | Design system                  | Component kit on `/dev/ui` — **look approved by you** |
| 2   | Supabase backend               | Tables, RLS, RPCs, storage, seed demo gym             |
| 3   | Auth + public + super admin    | Login, get-access, `/admin`, create gym + owner       |
| 4   | Setup wizard + plans + members | Onboarding, import, member CRUD, freeze               |
| 5   | Fees & payments                | Collect fee, receipts, WhatsApp share, void           |
| 6   | Check-in & attendance          | QR kiosk, offline queue, QR cards                     |
| 7   | Home, messages, member card    | Dashboard, reminder queue, `/m/:token` → **MVP done** |
| 8   | Growth features                | Leads, insights, expenses, trainers/PT, card phase 2  |
| 9   | Vercel deployment              | Production deploy, domain, backups, final checks      |

---

## Phase 0 — Project setup (git, tooling, foundation)

- `git init`, connect to `github.com/toufeeqahmed916/Gymery`, `.gitignore`, `.env.example`, first commit on `main`.
- Vite (latest) + React + TypeScript strict; ESLint + Prettier; path alias `@/`.
- Tailwind CSS + shadcn/ui (Radix) + `cn()` helper.
- Fonts: Bricolage Grotesque, Plus Jakarta Sans, Noto Nastaliq Urdu (self-hosted).
- `globals.css`: all tokens from §6.2–6.3 (purple scale, gradients, light/dark neutrals, status, chart colours, radii, shadows), type scale from §6.1.
- react-i18next with `en.json` / `ur.json`, `dir="rtl"` switch, language toggle.
- React Router, TanStack Query, react-hook-form + zod, date-fns(-tz) installed and wired.
- vite-plugin-pwa (manifest, theme `#6741EE`, purple icons, offline shell).
- Folder structure exactly as §5.
- `lib/format.ts` (`formatRs` with lakh/international grouping, `formatDate`, `daysLeft`), `lib/whatsapp.ts`.

**Done when:** `npm run dev` shows a blank purple-themed shell, EN/UR toggle flips RTL, typecheck + lint clean, pushed to GitHub.

**Your steps:** `git add .` → `git commit` → `git push origin main`. ✅ done

## Phase 1 — Design system (component kit)

Build every §6.4 component on a `/dev/ui` page, matching ref 1 closely:
HeroCard, StatTile, SegmentedControl, AmountDisplay, TrendChart, CategoryBar, RingChart, QuickActions, MemberRow/TransactionRow, MembershipCard, ProgressRow, AmountEntry, TileGrid, BottomNav (+ FAB), Sidebar (desktop), StatusBadge, WhatsAppButton, EmptyState, StreakCard, ProgressRing, Avatar. Light + dark variants, motion per §6.5, reduced-motion respected.

**Done when:** you review `/dev/ui` on mobile + desktop in EN/UR and **approve the look**. No screens are built before this.

**Your steps:** review `/dev/ui`, approve, then commit + push. ✅ done

## Phase 2 — Supabase backend

- Create Supabase project (free), link CLI, sign-ups **OFF**.
- Migrations: enums + all core tables from §10 (phase-2 tables too, so schema is stable).
- RLS: `my_gym_id()`, `is_super_admin()`, gym isolation on every table, write-block when gym not `active`, no `anon` access, payments no-delete.
- RPCs: `rpc_collect_payment`, `rpc_checkin`, `rpc_freeze/unfreeze`, `rpc_regenerate_card_token`, receipt counter, `get_member_card` (service_role only), views `v_member_status`, `v_dues`, `v_today_dashboard`.
- Storage buckets + policies (`logos` public; others private `gym_id/...`).
- `seed.sql` demo gym; generated TS types; `scripts/backup.ts`.

**Done when:** RLS test passes with 2 owner accounts (A never sees B) + anon sees nothing.

**Your steps** (full detail in [SUPABASE.md](SUPABASE.md)):

1. Create the Supabase project (free, region Mumbai).
2. Auth: sign-ups **OFF**, confirm email **OFF**, Site URL `http://localhost:5173`, redirect `http://localhost:5173/reset`.
3. Copy `.env.example` → `.env.local`, fill URL, anon key, service role key, sales WhatsApp, demo login.
4. Install Supabase CLI (Scoop), then `supabase login`, `supabase link --project-ref …`, `npm run db:push`, `npm run db:types` (or run the 7 migration files in the SQL Editor in order).
5. Create your own user in Authentication → Users, then `npm run admin:promote -- --email you@…`.
6. `npm run demo:setup`.
7. Commit + push (never `.env.local`).

## Phase 3 — Auth, public pages, super admin

- `/login`, `/forgot`, `/reset`, `/change-password` (forced), route guards (§11).
- `/get-access` swipeable feature cards + green WhatsApp CTA.
- Edge Functions: `admin-create-gym`, `admin-reset-password`.
- `/admin`: gyms list, new gym (credentials shown once + "Send on WhatsApp"), edit, extend subscription (platform payment), suspend/reactivate, reset password, export gym data, platform dashboard.
- Read-only mode banner when subscription ended.
- Moved to Phase 4 (needs the owner app): support mode (view a gym as its owner, logged). Demo gym reset stays `npm run demo:setup`.

**Done when:** you can create a gym in `/admin`, sign in as that owner, get forced to change password.

**Your steps:**

1. SQL Editor: run `supabase/migrations/20261222000800_admin.sql`.
2. Deploy the 2 Edge Functions from the dashboard, "Verify JWT" OFF (see [SUPABASE.md §4b](SUPABASE.md)).
3. Check `.env.local` has `VITE_SALES_WHATSAPP` (your number) and restart `npm run dev`.
4. Test: sign in as super admin → create a test gym → sign in as that owner in a private window → change password → lands on `/setup`.
5. Commit + push.

## Phase 4 — Setup wizard, plans, members

- Setup wizard: Excel/CSV import (mapping, preview, phone duplicates) → plans & fees → payment accounts + reminder settings → success.
- Plans screen (CRUD, tags, active toggle).
- Members list (search, filter pills, sort), profile, add/edit (PK phone format), memberships, freeze/unfreeze, card-token regenerate, deactivate, welcome message on WhatsApp.
- App shell: BottomNav (Home · Members · + · Insights · More), "+" action sheet, desktop sidebar.
- (Removed 2026-12-27: the admin only opens their own gym.) Support mode: super admin opens a gym as its owner from the gym detail page (logged in `admin_actions`, writes hidden).

**Your steps:**

1. SQL Editor → run `supabase/migrations/20261222001000_members.sql` and `20261222001100_member_fixes.sql` (one query each), then `notify pgrst, 'reload schema';`.
2. Test the import with a real Excel/CSV of your members.
3. Commit + push.

## Phase 5 — Fees & payments

- Collect fee (`AmountEntry`): member picker, renewal/dues, partial payments, method tiles, date, note, screenshot (compressed).
- Receipt numbering `{PREFIX}-{YYYY}-{0001}`, receipt PNG, share via Web Share / wa.me.
- Payments list (All · Paid · Partial · Pending), grouped by day, totals by method, void with reason, export.

**Your steps:**

1. SQL Editor → run `supabase/migrations/20261222001200_payments.sql`, then `notify pgrst, 'reload schema';`.
2. On your Android phone: collect a fee, tap "Send receipt on WhatsApp", pick WhatsApp, check the image + text.
3. Commit + push.

## Phase 6 — Check-in & attendance

- Full-screen kiosk scanner (QR) + last-4-digits fallback; big green/red result; expired block/warn setting.
- Dexie offline queue (check-ins, members, payments), sync on reconnect, "Offline — N items will sync" banner, idempotent RPCs.
- Attendance: today live, by date, per member, peak-hours chart; streaks.
- Member QR cards: image + A4 PDF sheet.

**Your steps:**

1. No SQL this phase (the check-in RPC already exists).
2. Phone tests: the camera needs HTTPS, so test the scanner after the Phase 9 deploy (or through an HTTPS tunnel). Until then use "Phone digits".
3. Offline test: open Members once while online, turn on airplane mode, check someone in, then turn the internet back on. The banner should clear and Attendance should show the check-in as "Offline".
4. Print a QR sheet from More → Member QR cards → A4 sheet, and scan a printed QR in check-in mode.
5. Commit + push.

## Phase 7 — Home, messages, member card (MVP finish)

- Home: HeroCard, QuickActions, Today to-do list, today's check-ins, collection trend, latest payments.
- Messages queue: grouped reminders, wa.me send → marked sent, skip, progress; templates EN/UR in Settings.
- pg_cron jobs (06:30 status refresh, 07:00 queue, 00:15 subscriptions).
- Settings screen (gym profile, receipts, payment accounts, rules, templates, grouping, language, theme, export, subscription, password, sign out).
- `member-card` Edge Function + `/m/:token` dark page (phase-1 content), `noindex`, rate-limited.

**Done when (MVP acceptance):** an owner can run a full day without paper and members receive their card link.

**Your steps:**

1. SQL Editor → run `supabase/migrations/20261223001300_messages_dashboard.sql`, then `20261223001400_messages_cron.sql` (one query each), then `notify pgrst, 'reload schema';`.
2. Database → Cron Jobs: you should now see 3 jobs (the two daily jobs from Phase 2 plus `gymery-message-queue` at 02:00 UTC = 07:00 PKT).
3. Edge Functions → Deploy a new function → Via Editor → name `member-card`, paste `supabase/functions/member-card/index.ts`, Deploy, then turn **Verify JWT OFF**.
4. `.env.local`: `VITE_APP_URL` = the address members will open (for now `http://localhost:5173`; after Phase 9 your Vercel/domain URL). Restart `npm run dev`.
5. Phone tests (only to your own numbers): open Messages, send one reminder on WhatsApp; open a member profile → Send member card; open the link on the phone and check the QR, dues, receipts.
6. Commit + push (Phases 5, 6 and 7 are all still uncommitted).

## Phase 8 — Growth features

- Leads + trials + convert to member; inactive alerts, win-back, birthdays.
- Insights (Month/Quarter/Year, trend, revenue by plan, member ring, KPIs, profit).
- Expenses + profit/loss + exports.
- Trainers (names only) + PT packages, sessions, commission; workout/diet plans; measurements.
- Referral tracking; member card phase 2 (streak, plans, progress, PT left).

- Pointer (hand) cursor on every clickable element across the app.

**Your steps:**

1. SQL Editor → run `supabase/migrations/20261224001500_growth.sql` (one query), then `notify pgrst, 'reload schema';`. Insights, PT selling, trainer stats, lead reminders and card phase 2 need it.
2. No Edge Function redeploy: `member-card` passes the new card fields through as they are.
3. Test: More → Leads (add, trial, convert), Expenses (add with receipt photo), Insights (Month/Quarter/Year + Export), Trainers & PT (trainer, package), member profile (Sell PT → Collect fee, mark session, workout/diet plan, measurements, referrals), then open that member's card link.
4. WhatsApp tests only to your own numbers (lead follow-up button).
5. Commit + push.

## Before launch · step 3 — add-ons and progress photos

- Plans → Add-ons: extras like a locker, steam or a shake. Sell from the member profile, collect like any fee; an add-on sold by mistake can be removed while unpaid.
- Measurements can carry a private progress photo (never on the member card).

**Your steps:**

1. SQL Editor → run `supabase/migrations/20261225001600_addons_photos.sql` (one query), then `notify pgrst, 'reload schema';`.
2. No Edge Function redeploy, no new bucket, no env change.
3. Test: Plans → Add-ons, member profile → Sell add-on → Collect fee, Measurements → Add with a photo.
4. Commit + push.

## Before launch · step 4 — security audit and automated tests

- Fixed: bad settings in one gym could stop the daily jobs of every gym; a member photo could point at another gym's file; the logo could be an outside address; the demo gym was not read-only; permissions the app never used are gone.
- `npm test` = unit tests + database/security tests. `npm run security:live` = checks the real project as a stranger (read-only).

**Your steps:**

1. Supabase → Authentication → Sign In / Providers: turn OFF "Allow new users to sign up".
2. SQL Editor → run `supabase/migrations/20261226001700_security_audit.sql` (one query), then `notify pgrst, 'reload schema';`.
3. `npm run security:live`: every line must have a tick.
4. Commit + push.

## Before launch · step 5 — phone-size check, English and Urdu

- All 33 screens checked at 360px in both languages: no sideways scroll, no missing texts, readable contrast, tap sizes. Signed-in screens also checked in the dark theme.
- Fixed: pages wider than the phone (profile, plans, add-ons, reports), pale grey/amber/green text, mixed Urdu-English order of names, dates and counts, cut trainer amounts and birth dates.
- Still by hand: the real gym, the camera and WhatsApp on a real phone (step 6 checklist).

## Before launch · one plan, own price per client

- Admin: Add client with the deal → waits under Requests → Approve creates the login, the gym and the first payment. One-time = lifetime.
- Owner: temporary password → new password → Payments and reminders (once) → dashboard. Excel import is on the Members page.

**Your steps:**

1. SQL Editor → run `supabase/migrations/20261227002000_client_requests.sql`, then `notify pgrst, 'reload schema';`.
2. No Edge Function redeploy, no env change.
3. Commit + push. Test A24 to A27 in `docs/TEST-CHECKLIST.md`.

## Phase 9 — Vercel deployment

- `vercel.json`: page links work after a reload, strict security headers (CSP), long caching for app files, member cards and app pages hidden from Google. If the Supabase project ever changes, change its address there too.
- Member card links use the live address by themselves (`vite.config.ts`). Set `VITE_APP_URL` in Vercel only to force another address. A missing key stops the build with a clear message.
- `public/og.jpg`: the picture WhatsApp shows when the link is shared.

**Your steps:**

1. Commit + push.
2. vercel.com → Add New → Project → import `Gymery` from GitHub. Leave the build settings as they are.
3. Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SALES_WHATSAPP`. Never the service role key or the demo login. → Deploy.
4. Supabase → Authentication → URL Configuration: Site URL = `https://YOUR-ADDRESS`, Redirect URLs + `https://YOUR-ADDRESS/reset` (keep the localhost one).
5. `.env.local`: nothing to change. Locally the app keeps using localhost.
6. `npm run security:live`, `npm run backup`, `npm run demo:setup`.
7. Part B of [TEST-CHECKLIST.md](TEST-CHECKLIST.md) on a real phone.
8. Optional: a domain (Vercel → Settings → Domains), then repeat step 4 with it and redeploy.

---

Phase 3 features (challenges, class booking, POS, multi-branch, WhatsApp API add-on) from CLAUDE.md §14 stay out of scope until after launch.
