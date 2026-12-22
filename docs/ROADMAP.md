# Gymery — Build Roadmap (Phase 0 → Phase 9)

Source of truth: [CLAUDE.md](../CLAUDE.md). Design: **Deep Plum** (`#35063E` primary, 3D tactile buttons, status as icon + text), owner app follows the `design-refs/ref-1` layout (light), member card page follows refs 2–4 in dark mode with plum instead of lime.

We work one phase at a time. Each phase ends with: typecheck + lint pass, test at 360px in **EN and UR (RTL)**, a small commit per feature, and your approval before the next phase.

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

## Phase 1 — Design system (component kit)

Build every §6.4 component on a `/dev/ui` page, matching ref 1 closely:
HeroCard, StatTile, SegmentedControl, AmountDisplay, TrendChart, CategoryBar, RingChart, QuickActions, MemberRow/TransactionRow, MembershipCard, ProgressRow, AmountEntry, TileGrid, BottomNav (+ FAB), Sidebar (desktop), StatusBadge, WhatsAppButton, EmptyState, StreakCard, ProgressRing, Avatar. Light + dark variants, motion per §6.5, reduced-motion respected.

**Done when:** you review `/dev/ui` on mobile + desktop in EN/UR and **approve the look**. No screens are built before this.

## Phase 2 — Supabase backend

- Create Supabase project (free), link CLI, sign-ups **OFF**.
- Migrations: enums + all core tables from §10 (phase-2 tables too, so schema is stable).
- RLS: `my_gym_id()`, `is_super_admin()`, gym isolation on every table, write-block when gym not `active`, no `anon` access, payments no-delete.
- RPCs: `rpc_collect_payment`, `rpc_checkin`, `rpc_freeze/unfreeze`, `rpc_regenerate_card_token`, receipt counter, `get_member_card` (service_role only), views `v_member_status`, `v_dues`, `v_today_dashboard`.
- Storage buckets + policies (`logos` public; others private `gym_id/...`).
- `seed.sql` demo gym; generated TS types; `scripts/backup.ts`.

**Done when:** RLS test passes with 2 owner accounts (A never sees B) + anon sees nothing.

## Phase 3 — Auth, public pages, super admin

- `/login`, `/forgot`, `/reset`, `/change-password` (forced), route guards (§11).
- `/get-access` swipeable feature cards + green WhatsApp CTA.
- Edge Functions: `admin-create-gym`, `admin-reset-password`.
- `/admin`: gyms list, new gym (credentials shown once + "Send on WhatsApp"), edit, extend subscription (platform payment), suspend/reactivate, reset password, support mode (logged), platform dashboard.
- Read-only mode banner when subscription ended.

**Done when:** you can create a gym in `/admin`, sign in as that owner, get forced to change password.

## Phase 4 — Setup wizard, plans, members

- Setup wizard: Excel/CSV import (mapping, preview, phone duplicates) → plans & fees → payment accounts + reminder settings → success.
- Plans screen (CRUD, tags, active toggle).
- Members list (search, filter pills, sort), profile, add/edit (PK phone format), memberships, freeze/unfreeze, card-token regenerate, deactivate, welcome message on WhatsApp.
- App shell: BottomNav (Home · Members · + · Insights · More), "+" action sheet, desktop sidebar.

## Phase 5 — Fees & payments

- Collect fee (`AmountEntry`): member picker, renewal/dues, partial payments, method tiles, date, note, screenshot (compressed).
- Receipt numbering `{PREFIX}-{YYYY}-{0001}`, receipt PNG, share via Web Share / wa.me.
- Payments list (All · Paid · Partial · Pending), grouped by day, totals by method, void with reason, export.

## Phase 6 — Check-in & attendance

- Full-screen kiosk scanner (QR) + last-4-digits fallback; big green/red result; expired block/warn setting.
- Dexie offline queue (check-ins, members, payments), sync on reconnect, "Offline — N items will sync" banner, idempotent RPCs.
- Attendance: today live, by date, per member, peak-hours chart; streaks.
- Member QR cards: image + A4 PDF sheet.

## Phase 7 — Home, messages, member card (MVP finish)

- Home: HeroCard, QuickActions, Today to-do list, today's check-ins, collection trend, latest payments.
- Messages queue: grouped reminders, wa.me send → marked sent, skip, progress; templates EN/UR in Settings.
- pg_cron jobs (06:30 status refresh, 07:00 queue, 00:15 subscriptions).
- Settings screen (gym profile, receipts, payment accounts, rules, templates, grouping, language, theme, export, subscription, password, sign out).
- `member-card` Edge Function + `/m/:token` dark page (phase-1 content), `noindex`, rate-limited.

**Done when (MVP acceptance):** an owner can run a full day without paper and members receive their card link.

## Phase 8 — Growth features

- Leads + trials + convert to member; inactive alerts, win-back, birthdays.
- Insights (Month/Quarter/Year, trend, revenue by plan, member ring, KPIs, profit).
- Expenses + profit/loss + exports.
- Trainers (names only) + PT packages, sessions, commission; workout/diet plans; measurements.
- Referral tracking; member card phase 2 (streak, plans, progress, PT left).

## Phase 9 — Vercel deployment

- Vercel project linked to GitHub, env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SALES_WHATSAPP`, `VITE_APP_URL`), SPA rewrites, preview deploys per branch.
- Supabase: production Auth URLs / redirect URLs, email templates, Edge Function secrets, cron verified.
- Custom domain (optional), PWA install check, Lighthouse ≥ 90 on mid Android, login route < 200 KB JS gzip.
- Final RLS audit, backup script run, demo gym reset, Sentry (optional).

---

Phase 3 features (challenges, class booking, POS, multi-branch, WhatsApp API add-on) from CLAUDE.md §14 stay out of scope until after launch.
