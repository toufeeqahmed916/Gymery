# CLAUDE.md — Gymery

> Read this whole file before writing any code. It is the single source of truth for what Gymery is, how it looks, how it is built and in what order. When something here conflicts with a habit or a default, this file wins. If something is missing or unclear, ask before inventing.

---

## 1. What Gymery is

**Gymery** is a gym management app for small and mid-size gyms in Pakistan (20 to 500 members). It replaces the paper register and Excel with one phone-first app that tracks members, collects fees, marks attendance by QR, reminds members on WhatsApp and shows the owner exactly where the money is.

It is the third app in a family with **Hostelry** (hostel management) and **Estatery** (real-estate listings). It follows the same business model, the same stack and the same login pattern.

**One-line pitch:** "Your gym's fees, members and growth on one phone, in Urdu and English, with WhatsApp reminders in one tap."

### The 8 problems Gymery solves (every feature must map to one)

1. Fees paid late, missed or never recorded
2. Payments not recorded properly (cash, partial payments, no receipts)
3. Members quitting silently without anyone noticing
4. Enquiries and walk-ins never followed up
5. Low income per member (no PT packages, upgrades, add-ons)
6. Owner has no clear numbers
7. Paper register and Excel mess
8. Local constraints: weak internet, power cuts, Urdu, cash + JazzCash/Easypaisa/bank transfer, low-cost Android phones

---

## 2. Business model and access (critical)

- **There is NO public sign-up. Anywhere. Ever.** Supabase Auth sign-ups are disabled.
- The public site has only: **Sign in**, **Forgot password**, **Get access** (marketing + WhatsApp button).
- The founder (super admin) sells Gymery personally. After the gym owner pays, the super admin creates the gym and the owner account from the **/admin** panel with a **random temporary password**, and sends the email + temporary password to the owner on WhatsApp.
- On first sign-in the owner **must change the password**, then fills **one page, Payments and reminders**, and lands on the dashboard. Later sign-ins go straight to the dashboard.
- **Single-user per gym, exactly like Hostelry and Estatery:** one owner login per gym. No staff accounts, no member accounts. Anyone at the gym desk uses the owner's app.
- Members never sign up, log in or install anything. They get a private **member card link** on WhatsApp (see §7.4).
- Each gym has a **subscription end date**. Owner is reminded 7 and 3 days before. If unpaid after the end date the gym becomes **read-only** (can view and export, cannot add or edit). Data is never deleted automatically.

### Onboarding workflow (build the app to support exactly this)

1. Owner finds Gymery (reel, referral, visit), opens `/get-access`, taps **"Get Gymery on WhatsApp"** (opens WhatsApp with a pre-filled message to the founder's number).
2. Founder shows a **demo gym** (seeded sample data, read-only demo login).
3. Owner pays (JazzCash / Easypaisa / bank transfer — outside the app).
4. Founder opens `/admin` → **Add client**: gym name, city, address, owner name, email, phone, and the **deal** (1/3/6/12 months or one-time, amount, paid by, note). There is **one plan**; the price is agreed with each client. The client waits under **Requests**; no login exists yet. After the client pays, the founder taps **Approve** (or Reject).
5. On Approve the system records the first payment and creates: auth user (temp password, `must_change_password = true`), `gyms` row with `owner_id` = that user, default membership plans, default message templates.
6. Admin panel shows the credentials once with a **"Send on WhatsApp"** button (wa.me link with the message pre-filled).
7. Owner signs in → forced **Change password** → one page: **Payments and reminders** (payment accounts shown in reminders, reminder days) → Home. Excel/CSV import lives on the Members page.

---

## 3. Users (only two logins)

| User | Where | Can |
| --- | --- | --- |
| **Super admin** (the founder) | `/admin` | Everything across all gyms: create/suspend gyms, create/reset owner logins, set subscription dates, see platform income. **Cannot open or read the data inside an owner's gym** (founder's decision, 2026-12-27; enforced by RLS). "Open app" opens the founder's **own** gym |
| **Gym owner** | `/app` | Everything in their own gym. One login per gym; whoever sits at the desk uses it |
| Member | no login | Opens their private member card link (`/m/:token`) from WhatsApp in any browser. Read-only. Nothing to install |

There are **no staff or member accounts**. Trainers are just names stored on the gym (for assigning members and PT), not users.

Data isolation is enforced **in the database (RLS)**: an owner can only ever read or write rows of the gym they own.

---

## 4. Tech stack (all free)

Same stack as Estatery/Hostelry. Do not add paid services.

| Layer | Choice |
| --- | --- |
| Build | Vite (latest) + React + TypeScript (strict) |
| Styling | Tailwind CSS + shadcn/ui (Radix) + `cn()` helper (clsx + tailwind-merge) |
| Icons | lucide-react |
| Routing | React Router |
| Server state | TanStack Query |
| Forms | react-hook-form + zod |
| i18n | react-i18next — English + Urdu (RTL) |
| Charts | Recharts (custom-styled to match the design) |
| Dates | date-fns (+ date-fns-tz, timezone `Asia/Karachi`) |
| Animations | CSS only, subtle (Framer Motion was removed: 50 KB for a few bars) |
| PWA | vite-plugin-pwa (installable, offline shell) |
| Offline queue | Dexie (IndexedDB) for check-ins and drafts made offline |
| Backend | Supabase **free plan**: Postgres, Auth (sign-ups OFF), Storage, Edge Functions, pg_cron |
| QR | `qrcode` (generate), `html5-qrcode` or `@zxing/browser` (scan) |
| Receipts / exports | `html-to-image` for receipt PNG, `jspdf` for PDF, `xlsx` (SheetJS) / `papaparse` for import/export |
| WhatsApp | **`wa.me` click-to-chat links only** (free). No WhatsApp API, no whatsapp-web.js/Baileys (ban risk, breaks WhatsApp terms) |
| Email | Supabase built-in email for password reset (Resend free tier as SMTP if limits are hit) |
| Hosting | Vercel (`vercel.json`: page rewrites, security headers, caching). Its free plan is for non-commercial use; Cloudflare Pages is the free commercial alternative |
| Errors | Sentry free tier (optional) |

**Not used:** AI/LLM APIs, paid SMS, WhatsApp Business API, payment gateways (phase 1).

### Supabase free plan rules
- Daily gym use keeps the project active; it pauses after ~1 week of no activity.
- **No automatic backups on free plan** → provide `scripts/backup.ts` (tables, login emails and storage files) (no per-gym export in the admin panel: owners export their own data). Founder runs it weekly.
- Keep storage small: compress images client-side (max 1280px, WebP/JPEG ~0.75) before upload. Logos ≤ 200 KB, member photos ≤ 150 KB, payment screenshots ≤ 300 KB.

---

## 5. Project structure

```
gymery/
├─ CLAUDE.md
├─ docs/design-refs/          # the reference screenshots (see §6.9)
├─ public/                     # icons, manifest images, og image
├─ supabase/
│  ├─ migrations/              # SQL: tables, enums, RLS, functions, cron
│  └─ functions/               # Edge Functions (Deno)
│  │  ├─ admin-create-gym/
│  │  ├─ admin-reset-password/
│  │  ├─ member-card/          # public, token → member card data
│  │  └─ _shared/
├─ src/
│  ├─ main.tsx, App.tsx, router.tsx
│  ├─ lib/                     # supabase client, cn, format (money/date), whatsapp, qr, receipts, i18n
│  ├─ styles/globals.css       # tokens (CSS variables), fonts
│  ├─ components/
│  │  ├─ ui/                   # shadcn primitives (restyled)
│  │  ├─ brand/                # Logo, BrandMark, GymBrand (white-label)
│  │  ├─ layout/               # AppShell, BottomNav, TopBar, Sidebar (desktop), PageHeader
│  │  └─ shared/               # HeroCard, StatTile, SegmentedControl, AmountDisplay, ProgressRing, MemberRow, EmptyState, StatusBadge, WhatsAppButton ...
│  ├─ features/
│  │  ├─ auth/  get-access/  setup/
│  │  ├─ home/  members/  plans/  payments/  attendance/
│  │  ├─ messages/  leads/  insights/  expenses/  trainers/  settings/
│  │  ├─ admin/                # super admin panel
│  │  └─ member-card/          # public read-only /m/:token page
│  ├─ hooks/  types/  i18n/en.json  i18n/ur.json
│  └─ offline/                 # Dexie db + sync
└─ package.json
```

Each feature folder holds its `api.ts` (Supabase queries + TanStack Query hooks), `schemas.ts` (zod), components and pages.

---

## 6. Design system

The look is a **premium fintech app**, applied to a gym: big confident numbers, a deep plum gradient hero card, soft white cards, 3D tactile buttons, smooth charts and a floating bottom nav. Deep plum (#35063E) is the only brand colour. Reference screenshots are in `docs/design-refs/` (see §6.9).

### 6.1 Fonts (same as Estatery)

- **Display / headings / big numbers:** `Bricolage Grotesque Variable`
- **Body / UI / labels / tables:** `Plus Jakarta Sans Variable`
- **Urdu:** `Noto Nastaliq Urdu` (body) — used automatically when `lang="ur"`; give Urdu text +10% line-height.

Install (self-hosted, free, works offline):

```bash
npm i @fontsource-variable/bricolage-grotesque @fontsource-variable/plus-jakarta-sans @fontsource/noto-nastaliq-urdu
```

```ts
// main.tsx
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/noto-nastaliq-urdu/400.css';
import '@fontsource/noto-nastaliq-urdu/600.css';
```

```css
--font-display: "Bricolage Grotesque Variable", "Plus Jakarta Sans Variable", system-ui, sans-serif;
--font-sans: "Plus Jakarta Sans Variable", system-ui, sans-serif;
--font-urdu: "Noto Nastaliq Urdu", "Plus Jakarta Sans Variable", serif;
```

Numbers use `font-variant-numeric: tabular-nums` in tables and lists.

**Type scale**

| Token | Size / line-height | Font | Weight | Use |
| --- | --- | --- | --- | --- |
| `display-xl` | 44 / 48 | display | 700 | Hero amount ("Rs 2,48,600") |
| `display-lg` | 34 / 40 | display | 700 | Screen big number (Insights total, Add-fee amount) |
| `h1` | 24 / 30 | display | 700 | Screen titles |
| `h2` | 18 / 24 | display | 600 | Section titles ("Spending trend", "Today's messages") |
| `title` | 16 / 22 | sans | 600 | Card titles, member names |
| `body` | 14 / 20 | sans | 400–500 | Default text |
| `caption` | 12 / 16 | sans | 500 | Labels, dates, helper text |
| `micro` | 11 / 14 | sans | 600, uppercase, +0.04em | Stat labels inside hero ("DAILY AVERAGE") |

**Amount style (from refs):** big amount with the main part in full white/ink and the smaller trailing part lighter, e.g. `Rs 2,48,` **600** or `€2,348`**.60** — implement `<AmountDisplay value prefix="Rs" />` that renders the last group (or paisa) at 60% opacity. Use Pakistani digit grouping (`en-PK`: 2,48,600) — make grouping a setting (`lakh` vs `international`), default lakh.

### 6.2 Colours — Deep Plum

> Updated 2026-12-22 by the founder: the brand colour is **deep plum `#35063E`** (replaces the earlier violet `#6741EE`). Tokens live in `src/styles/globals.css` as `brand-*`.

Define as CSS variables in `globals.css` and map to Tailwind. Support **light** (default for the owner app) and **dark** (default for the member card page, optional for owner).

**Brand plum scale** (`brand-*`)

| Token | Hex |
| --- | --- |
| `brand-50` | `#FAF5FB` |
| `brand-100` | `#F3E8F5` |
| `brand-200` | `#E6CFEA` |
| `brand-300` | `#CFA6D6` |
| `brand-400` | `#B077BA` (focus ring) |
| `brand-500` | `#8E4A9A` |
| `brand-600` | `#6E2A7B` (accent: chart lines, links, active icons; primary in dark mode) |
| `brand-700` | `#561766` |
| `brand-800` | `#440C51` |
| `brand-900` | `#35063E` ← **primary** |
| `brand-950` | `#210228` |

**Gradients**
- `--gradient-hero`: `linear-gradient(145deg, #6E2A7B 0%, #440C51 40%, #35063E 68%, #210228 100%)` — hero card, FAB, Add-fee header.
- Glows over the hero: white `rgba(255,255,255,0.16)` top-left + orchid `rgba(176,119,186,0.28)` bottom-right.
- `--gradient-dark-hero` (dark mode / member card page): `linear-gradient(160deg, #440C51 0%, #210228 55%, #0E0910 100%)`.

**Neutrals — light** (faintly plum-tinted)

| Token | Hex | Use |
| --- | --- | --- |
| `bg` | `#F7F4F8` | App background |
| `surface` | `#FFFFFF` | Cards |
| `surface-2` | `#F3EEF4` | Inputs, segmented track, chips |
| `border` | `#ECE5EE` | Card borders, dividers |
| `ink` | `#1D1020` | Primary text |
| `ink-2` | `#4F4153` | Secondary text |
| `ink-3` | `#716475` | Captions, placeholders ("muted") |

**Neutrals — dark**

| Token | Hex |
| --- | --- |
| `bg` | `#0E0910` |
| `surface` | `#181019` |
| `surface-2` | `#221725` |
| `border` | `#342638` |
| `ink` | `#F7F1F8` |
| `ink-2` | `#CFC3D2` |
| `ink-3` | `#94879A` |

**Status colours** — calm tones, shown as **icon + text only** (no coloured dot pills, no tinted pill backgrounds):

| Status | Light | Dark | Use |
| --- | --- | --- | --- |
| `success` | `#2A7549` | `#5FBF8A` | Paid, Active, Checked in |
| `warning` | `#965800` | `#E0A64B` | Expiring, Partial, Due today |
| `danger` | `#C0392B` | `#F08A80` | Overdue, Expired, Inactive |
| `info` | `#5B6B9A` | `#9AAAD6` | Frozen, Trial, Lead |

**Chart categorical** (plum-led, muted): `#35063E` plum, `#B077BA` orchid, `#D4895A` copper, `#5E9C83` sage, `#C9A33A` gold, `#6F86B8` slate.

**Rule:** plum is for brand, primary actions, active states and the hero. No lime/neon, no bright green/blue/red pills — the UI should feel calm and premium, not "AI template".

**Buttons are 3D / tactile:** plum gradient face, soft top highlight, a darker 4px bottom edge, and the button sinks 3px when pressed (`.btn-3d-*` classes in `globals.css`). Variants: primary (plum), secondary (white), WhatsApp (green), on-hero (white on plum).

### 6.3 Shape, depth, spacing

- Radius: cards `24px`, hero `28px`, inner tiles `18px`, inputs/buttons `14px`, pills/segmented/nav `9999px`.
- Shadows (light): cards `0 1px 2px rgba(21,18,31,0.04), 0 8px 24px rgba(21,18,31,0.06)`; hero `0 18px 40px -12px rgba(103,65,238,0.55)`; floating nav `0 12px 32px rgba(21,18,31,0.18)`.
- Dark mode: no heavy shadows; use `border` + slightly lighter `surface`.
- Spacing: 4px grid. Screen padding 20px (mobile), card padding 16–20px, gap between cards 12–16px.
- Touch targets ≥ 44px. Primary buttons 52px tall, full width on mobile.

### 6.4 Core components (match the refs)

| Component | Description | Ref |
| --- | --- | --- |
| `HeroCard` | Plum gradient card at top of Home: greeting/gym name + month pill, label "Collected this month", `display-xl` amount, sub-line "of Rs 3,50,000 expected · 71% · 9 days left", and a **3-stat strip** inside (rounded inner panel, white 12% overlay): "Due today", "Expiring (7d)", "Pending" each with value and small delta | Ref 1 left |
| `StatTile` | White card: icon chip, label, big number, small delta (+8% vs last month) or mini progress bar | Ref 1, ref 2 right |
| `SegmentedControl` | Pill track (`surface-2`) with sliding white pill (light) / plum pill (dark): "Month · Quarter · Year", "Members · History", "All · Paid · Pending · Overdue" | Ref 1 middle, ref 3 |
| `TrendChart` | Smooth area/line chart, plum line 2.5px, gradient fill plum→transparent, dashed comparison line for last period, floating value pill on the active point, x-axis small muted labels | Ref 1 middle, ref 3 left |
| `CategoryBar` | Row: coloured icon chip + label + thin progress bar + amount right | Ref 1 middle ("Category breakdown") — use for "Revenue by plan", "Expenses by type" |
| `RingChart` | Concentric rings or segmented donut with total in the centre | Refs 2, 3 — use for "Members: Active / Expiring / Expired / Frozen" |
| `QuickActions` | Row of 4 round icon buttons with labels: **Add member · Collect fee · Check-in · Reminders** | Ref 2 left, ref 4 right ("Quick access") |
| `MemberRow` / `TransactionRow` | Avatar (photo or initials on tinted circle), name, sub-line (plan · date), right side amount or `StatusBadge` | Ref 2 left, ref 4 right |
| `MembershipCard` | Card showing plan name, "Valid till 24 Jan", days-left ring/progress, Renew button | Ref 4 right, ref 3 "Saving plans" rows |
| `ProgressRow` | Title + subtitle + right amount + progress bar + "62% progress" caption | Ref 3 right — use for PT packages (sessions used), dues partially paid |
| `AmountEntry` | Full-screen-top plum header with back button, title, "Enter amount", `display-lg` editable amount, sub-line; below it a white sheet with category tiles, date + payment-method fields, note, attach screenshot, full-width primary button "Save fee · Rs 3,000" | Ref 1 right ("Add expense") — use for **Collect fee** and **Add expense** |
| `TileGrid` | 3-column selectable tiles with icon + label; selected tile has plum border + `brand-50` fill | Ref 1 right (categories) — use for plan picker, payment method, expense type |
| `BottomNav` | Floating pill nav (mobile), 4 items + centre raised round **"+"** FAB in plum gradient (3D). Light: white pill; dark: near-black pill with active item as plum pill containing icon + label | Ref 1, ref 2, ref 4 |
| `StatusBadge` | Icon + text in the calm status colour, no pill background, no dot | — |
| `WhatsAppButton` | Green (#25D366) round or pill button with WhatsApp icon; opens wa.me link | — |
| `EmptyState` | Soft illustration (simple shapes), one sentence, one action | — |
| `StreakCard` (member card page) | Flame/ring, "12 days", week dots | Ref 4 left |

Desktop (≥1024px): left sidebar instead of bottom nav, content max-width 1200px, cards in a 12-column grid; the hero spans 8 columns with stat tiles beside it.

### 6.5 Icons, imagery, motion
- lucide-react, stroke 1.75–2, size 20 (nav 22). Icon chips: 36–40px rounded-full or rounded-xl with tinted bg (`brand-50` or category tint).
- Avatars: 40px, initials fallback on tinted bg derived from name hash.
- Motion: 150–250ms ease-out; cards fade/slide 8px on mount; numbers count up once on Home; segmented pill slides; FAB press scale 0.96. Respect `prefers-reduced-motion`.
- No stock photos of real people in the UI.

### 6.6 White-label
Gymery's logo is the **G barbell** (`src/components/brand/Logo.tsx`): `LogoMark` without background is the normal version, `BrandMark` (white on plum tile) only where an app icon is shown. Files for sharing are in `public/brand/`.
Like Estatery's `brandContext`: the logged-in gym's **name and logo** appear in the top bar, receipts, QR posters and WhatsApp messages. Gymery branding appears on sign-in, get-access and a small "Powered by Gymery" in settings/receipt footer.

### 6.7 RTL and Urdu
- Language toggle (EN / اردو) on sign-in, get-access and settings; saved per user.
- `dir="rtl"` on `<html>` for Urdu; use Tailwind logical properties (`ps-`, `pe-`, `ms-`, `me-`, `start`, `end`). Charts and numbers stay LTR.
- All strings via i18next keys; no hard-coded text.
- Mixed-script text: names use `dir="auto"`, joined parts use `dotJoin()` (never `.join(' · ')`), and `t()` isolates Latin values by itself. For texts that are copied or sent, pass `interpolation: { escapeValue: false }`.

### 6.8 Accessibility
Contrast AA, focus rings (2px brand-400 offset 2), labels on all inputs, status never by colour only, tap targets ≥ 44px.

### 6.9 Reference screenshots
Put the provided images in `docs/design-refs/`:
- `ref-1-finance-light-purple.png` — **primary reference**: purple hero, insight chart, category bars, add-amount screen, floating nav with centre +.
- `ref-2-banking-dark.jpg` — quick actions row, recent transactions, concentric ring analytics, dark floating nav with active pill.
- `ref-3-fintech-dark.jpg` — filter pills, smooth dual-line chart with value pill, income/outcome tiles, progress rows.
- `ref-4-fitness-dark.jpg` — member-app mood: streak, calories ring, membership card with "Valid till", quick access (Check in, Book class, My plan, Nutrition).

The owner app follows **ref 1 (light) layout in deep plum**. The member card page follows **refs 2–4 in dark mode with plum instead of lime**. Take layout and component ideas from the refs, not their brand names, data or images.

---

## 7. Screens

### 7.1 Public (no login)
1. **`/login`** — Gymery mark + name, tagline "Run your gym with ease", Email, Password (show/hide), "Forgot?", primary **Sign in**, language toggle top-right. Below the form a card: avatar-chip icon, "New gym owner?" / "See what Gymery can do for your gym", button **Get access** → `/get-access`. No sign-up link.
2. **`/get-access`** — top bar (logo + language toggle). Feature cards that move by themselves every 2 seconds and can be swiped (each: illustrated mock card + title + one line), dots indicator:
   - "Know who owes today" — due/late/paid list mock, "Reminder sent"
   - "QR check-in" — QR + "Checked in 6:42 AM"
   - "Receipts on WhatsApp" — numbered receipt mock "GYM-2026-0042 · Rs 3,000 · Paid by JazzCash"
   - "Catch members before they quit" — "7 days inactive · Ali Raza" + WhatsApp
   - "Your monthly hisaab" — profit card
   - "Your gym, your app" — gym name/logo on phone, English · اردو
   Sticky bottom: green **"Get Gymery on WhatsApp"** (wa.me to founder number from env `VITE_SALES_WHATSAPP`, pre-filled "Assalam o Alaikum, I want Gymery for my gym: ___") and "Already have an account? **Sign in**".
3. **`/forgot`** — email → Supabase reset email. **`/reset`** — new password.
4. **`/change-password`** — forced on first login when `must_change_password = true`.

### 7.2 Owner app (`/app`)
Side panel (desktop): **Home · Members · Payments · Attendance · Expenses · Insights · More**; tapping the gym's name at the bottom opens Settings. Bottom nav (mobile): **Home · Members · (+) · Insights · More**. The "+" opens an action sheet: Add member, Collect fee, Check-in mode, Add lead, Add expense.

1. **First login page**: payment accounts + reminder settings, once, then Home. **Members → Import from Excel** (`/app/members/import`): column mapping, preview, duplicates by phone.
2. **Home**
   - `HeroCard` (collected this month vs expected, 3-stat strip)
   - `QuickActions`
   - **Today** card list (the to-do): "Fees due today (5)", "Expiring in 7 days (8)", "Inactive 7+ days (4)", "New leads (2)", "Trials ending (1)" — each opens a filtered list with WhatsApp buttons
   - **Today's check-ins** (count + last 5 with time)
   - **Collection trend** small chart (this month vs last)
   - **Latest payments** list
3. **Members** — search (name/phone), filter pills (All · Active · Expiring · Expired · Frozen · Pending dues · Inactive), sort; `MemberRow` with status badge and days left; FAB add.
4. **Member profile** — header (photo, name, phone, WhatsApp + call buttons, status), `MembershipCard` (plan, valid till, days-left ring, Renew/Freeze), dues card (balance + Collect), tabs: **Payments · Attendance · Plans (workout/diet) · Measurements · Notes · Messages log**. Actions: edit, change plan, freeze/unfreeze, **send member card link on WhatsApp**, regenerate card link, deactivate.
5. **Add / edit member** — name, phone (PK format `03XXXXXXXXX` → stored `+923XXXXXXXXX`), gender, date of birth, CNIC (optional), photo, emergency contact, fitness goal, health notes, join date, plan (TileGrid), start date, admission fee, discount (with reason), first payment (amount, method, screenshot), trainer (pick from the gym's trainer names, optional). On save: offer **"Send welcome + member card on WhatsApp"**.
6. **Collect fee** (`AmountEntry` pattern) — member picker, plan/renewal or dues, amount (prefilled), method tiles (Cash, JazzCash, Easypaisa, Bank, Raast, Other), date, note, attach screenshot → **Save** → success sheet with receipt preview and **Send receipt on WhatsApp**.
7. **Payments** — segmented (All · Paid · Partial · Pending), list grouped by day, totals by method, export.
8. **Check-in mode** (kiosk on the owner's phone/tablet at the desk) — full-screen camera scanner; member shows the QR on their member card page (or the QR image sent on WhatsApp), or the desk types the last 4 digits of the phone → pick member. Big result: green "Checked in · Ali Raza · 6:42 AM · 12-day streak" or red "Membership expired on 20 Dec · Collect fee". Works offline (queue).
9. **Attendance** — today's log (live), by date, per member, peak-hours bar chart.
10. **Messages ("Today's messages")** — grouped queues: Renewal reminders, Due fees, Inactive follow-ups, Win-back, Birthdays, Lead follow-ups. Each row: member, template preview, **WhatsApp** button (opens wa.me, marks as sent), "Skip". Progress "6 of 10 sent". Templates editable in Settings (EN + UR).
11. **Leads** — pipeline pills (New · Contacted · Trial · Joined · Lost), add lead (name, phone, source: walk-in/call/Instagram/Facebook/referral, interest, budget, follow-up date), trial pass (1–3 days), convert to member in one tap.
12. **Insights** — segmented Month/Quarter/Year; total collected `display-lg` + delta; `TrendChart`; `CategoryBar` revenue by plan; `RingChart` member status; KPIs: new members, renewals, churned, renewal rate, avg revenue per member, PT revenue, expenses, **profit**; collections by payment method.
13. **Expenses** — `AmountEntry` add (rent, electricity, salaries, equipment, maintenance, marketing, other), list, monthly total, profit/loss.
14. **Trainers / PT** — trainer list (name, phone, monthly salary, commission %; **names only, not logins**), members per trainer, PT packages (sessions count, price, validity), sell to member, mark session used, commission calculated.
15. **Plans** — membership plans (name, duration in days/months, price, admission fee, perks, tag "Popular"/"Best value", active toggle), add-ons.
16. **Settings** — gym profile (name, logo, address, phone, timings, weekly off day), receipt settings (prefix, footer), payment accounts text (JazzCash/Easypaisa/bank numbers shown in reminders), reminder rules (days before expiry, inactive days), message templates EN/UR, digit grouping, language, theme, export data (Excel/PDF), subscription status, change password, sign out.
17. **Member QR cards** — printable/shareable QR card per member (gym logo, name, member code) as image or A4 PDF sheet.

### 7.3 Super admin (`/admin`)
- Gyms list: name, city, owner, members count, last active, agreed fee, subscription end (or Lifetime), status (active/expiring/read-only/suspended), paid/unpaid.
- Tabs: **Requests** (Waiting · Approved · Rejected) · Gyms · To do · Settings.
- Add client + Approve (see §2), edit gym, record next payment (amount, method, months or one-time; the dates follow), suspend/reactivate, reset owner password (new temp password + WhatsApp share), demo gym reset (`npm run demo:setup`).
- **Open app** → the founder's own gym (`admin_open_own_gym()`, made on first use, never counted as a customer). A "Gymery admin" link in the app leads back. No support mode and no export of an owner's gym.
- Platform dashboard: active gyms, MRR, renewals due this week.

### 7.4 Member card page (`/m/:token`, no login, no install, dark theme)
Instead of a member app, every member gets a **private link** like `https://gymery.app/m/k7Qx9Lr2...` sent on WhatsApp when they join (and inside every receipt/reminder message). It opens in any phone browser. Members can optionally "Add to Home Screen", but nothing is required.

- **Token:** random, unguessable (≥ 24 chars, URL-safe), stored on the member row. Owner can **regenerate** it (old link stops working) from the member profile.
- **Read-only.** The page loads data through one security-definer RPC `get_member_card(token)` that returns only safe fields for that one member. It never exposes phone, CNIC, health notes or other members. No Supabase session is created.
- **Phase 1 content:** gym name + logo, member name + photo, plan, status badge, "Valid till 24 Jan · 12 days left" ring, **check-in QR** (big, bright, for scanning at the desk), dues balance with the gym's payment accounts and a "Send payment screenshot on WhatsApp" button (wa.me to the gym's number), last 5 receipts (view/download image), gym timings.
- **Phase 2 content:** streak card + this month's attendance dots, workout plan (today + week), diet plan (calories/macros), progress (weight/measurements chart), PT sessions left, challenges/leaderboard (first names only, opt-in).
- Page `noindex`, no analytics tracking of members, rate-limit the RPC.

---

## 8. Business rules

- **Money:** store as integer **rupees** (`bigint`), never floats. Display `Rs 3,000`. Currency PKR only.
- **Timezone:** all date logic in `Asia/Karachi`. Store `timestamptz`; derive dates with the gym's timezone.
- **Membership period (fixed fee date):** a month is a calendar month: 26 Dec – 25 Jan (30 days = 1 month, 365 = 12 months, other lengths are counted in days). Rules live twice and are tested against each other: SQL `plan_end` / `next_cycle_start` and `src/lib/cycle.ts`.
- **Renewal:** always continues from the day after the old `end_date`, early **or late** (up to 30 days late), so the fee date never moves. More than 30 days late = the member had left: starts today. The owner can pick another start ("Start from today" on Collect fee, start date on Renew).
- **Will pay later (`members.pay_by`):** the member says when they will pay (today … +31 days). Until that day check-in works (with a "Fee not paid yet" note) and fee reminders wait; on the day a reminder is made; after it check-in is refused again and the app shows "Promised 1 Jan, not paid". Renewing or clearing all dues removes it.
- **Member status** (computed, also refreshed daily by cron):
  - `active`: today ≤ end_date and not frozen
  - `expiring`: active and end_date within `settings.expiring_days` (default 7)
  - `expired`: today > end_date. The app shows it as **Not paid** (with days late, the renewal fee and "Remind on WhatsApp") for the first 30 days, then as Expired (`src/features/members/late.ts`)
  - `frozen`: active freeze period covers today
  - `inactive` flag (separate): active member with no check-in for `settings.inactive_days` (default 7)
- **Freeze:** freeze from/to; on unfreeze or end, `end_date += frozen days`. Max freeze days per plan (setting).
- **Partial payments:** a membership charge (`invoice`) has `amount_due`; payments reduce `balance`. Status `paid` / `partial` / `pending` / `overdue` (past due date).
- **Discounts:** reason required, stored on the membership.
- **Receipts:** per-gym sequence, format `{PREFIX}-{YYYY}-{0001}` (prefix default from gym name initials). Never reused, even if a payment is voided. Payments are **voided, not deleted** (reason required, kept in history).
- **Check-in:** one check-in per member per day counts for streak/attendance (further scans just show "already checked in"). Expired members are blocked with "Collect fee", "Will pay later" and "Let in today only" (owner setting: block or allow with warning).
- **Streak:** consecutive days with check-in, skipping the gym's weekly off day(s).
- **Reminders (queue generation, daily 7:00 AM via cron):** renewal at D-7, D-3, D-1 (configurable) and overdue at D+1, D+3, D+7 (or on the promised day and 2 days after it); inactive at 7 days; win-back at 15/30/60 days after expiry; birthdays; lead follow-ups at day 1/3/7; trial ending. Each queue item stores template, rendered text, status (`pending`/`sent`/`skipped`), sent_by, sent_at. Renewing or a new promise skips waiting fee reminders. Do not duplicate the same reminder for the same member+reason+date.
- **Gym subscription:** if `gyms.subscription_end < today` → read-only mode (RLS denies writes, UI shows a banner with "Contact Gymery on WhatsApp").

---

## 9. WhatsApp (free, wa.me)

```ts
// src/lib/whatsapp.ts
export const toIntlPK = (phone: string) => phone.replace(/\D/g, '').replace(/^0/, '92'); // 03001234567 -> 923001234567
export const waLink = (phone: string, text: string) =>
  `https://wa.me/${toIntlPK(phone)}?text=${encodeURIComponent(text)}`;
```

- Open with `window.open(link, '_blank')` (on Android PWA this opens the WhatsApp app). Then mark the queue item as `sent`.
- Receipt / QR image sharing: use the Web Share API (`navigator.share({ files })`) when available so the owner can pick WhatsApp; fallback: download the image + open wa.me with the text.
- Templates use variables: `{member_name} {gym_name} {plan} {end_date} {days_left} {amount} {balance} {payment_accounts} {receipt_no} {trainer_name}`.
- Default templates (both languages), e.g.:
  - EN renewal: "Assalam o Alaikum {member_name}, your {gym_name} membership ends on {end_date} ({days_left} days left). Fee: Rs {amount}. Pay via {payment_accounts}. Thank you!"
  - UR renewal: "السلام علیکم {member_name}، {gym_name} میں آپ کی ممبرشپ {end_date} کو ختم ہو رہی ہے ({days_left} دن باقی)۔ فیس: {amount} روپے۔ ادائیگی: {payment_accounts}۔ شکریہ!"
  - Inactive: "Hi {member_name}, we missed you at {gym_name} this week! Your trainer {trainer_name} is waiting. See you today?"
  - Receipt: "Payment received ✔ {gym_name} · Receipt {receipt_no} · Rs {amount} · {plan} valid till {end_date}. Your card: {card_link}"
  - Welcome: "Welcome to {gym_name}, {member_name}! Your membership card, QR for entry and receipts: {card_link}"
- Variable `{card_link}` = `${APP_URL}/m/${card_token}`; include it in welcome, receipt and renewal messages.
- **Never** use whatsapp-web.js, Baileys or any unofficial automation.

---

## 10. Database (Supabase / Postgres)

All gym data tables have `gym_id uuid not null references gyms(id)`, `created_at`, `updated_at`, `created_by`. Use UUID PKs. Enums as Postgres enums.

Core tables:

- `gyms` — id, **owner_id (unique, references auth.users)**, name, slug, logo_url, city, address, phone, whatsapp_phone, timings jsonb, weekly_off int[], receipt_prefix, settings jsonb (expiring_days, inactive_days, reminder_days, block_expired_checkin, digit_grouping, payment_accounts text, language default), plan_tier, subscription_end date, status (`active`,`read_only`,`suspended`), setup_done bool, is_demo bool
- `profiles` — id (= auth.users.id), full_name, phone, language, theme, must_change_password bool, is_super_admin bool
- `trainers` — id, gym_id, name, phone, salary, commission_pct, active (**names only, not logins**)
- `plans` — id, gym_id, name, duration_days, price, admission_fee, perks text[], tag, freeze_max_days, active, sort
- `members` — id, gym_id, member_code (short, for QR), full_name, phone, gender, dob, cnic, photo_url, emergency_contact, goal, health_notes, trainer_id (→ trainers), join_date, status (cached), last_checkin_at, streak, source, referred_by, **card_token (unique)**, pay_by (promised pay date), active
- `memberships` — id, gym_id, member_id, plan_id, start_date, end_date, price, discount, discount_reason, status
- `freezes` — id, gym_id, membership_id, from_date, to_date, reason
- `invoices` — id, gym_id, member_id, membership_id nullable, type (`membership`,`admission`,`pt`,`product`,`other`), amount_due, due_date, balance, status
- `payments` — id, gym_id, member_id, invoice_id, amount, method (`cash`,`jazzcash`,`easypaisa`,`bank`,`raast`,`other`), paid_at, receipt_no, screenshot_url, note, voided bool, void_reason, voided_at
- `receipt_counters` — gym_id, year, last_no (incremented in a SQL function with row lock)
- `checkins` — id, gym_id, member_id, checked_at, source (`qr`,`manual`,`offline_sync`)
- `leads` — id, gym_id, name, phone, source, interest, budget, stage, next_follow_up, trial_start, trial_end, converted_member_id, notes
- `message_templates` — id, gym_id, key, language, body
- `message_queue` — id, gym_id, member_id/lead_id, reason, template_key, text, due_date, status, sent_at
- `addons` — id, gym_id, name, price, active (extras like locker/steam; sold with `rpc_sell_addon`, which adds a `product` invoice; `rpc_cancel_addon` undoes an unpaid one)
- `pt_packages`, `pt_sales` (sessions_total, sessions_used, trainer_id, price), `pt_sessions`
- `workout_plans`, `diet_plans` (jsonb days/meals; calories, protein, carbs, fat), `measurements` (weight, body_fat, chest, waist, arms, photo_url, date). Progress photos: private `member-photos` bucket at `gym_id/progress/<measurement_id>.webp`, never on the member card
- `expenses` — id, gym_id, category, amount, spent_at, note, receipt_url
- `gyms.fee_amount`, `gyms.fee_months` = the deal (months null = one-time, stored with `subscription_end` 2099-12-31 = lifetime). `plan_tier` is no longer used in the app
- Platform: `client_requests` (waiting clients, super admin only; the `gym_from_request` trigger turns one into "approved" + first payment when its gym is created), `platform_payments` (gym_id, amount, method, period_from, period_to, note), `admin_actions` (super admin activity)

**Views / RPCs:** `v_member_status`, `v_today_dashboard(gym_id)`, `rpc_collect_payment(...)` (one transaction: payment + receipt number + invoice balance + membership extension), `rpc_checkin(member_code)`, `rpc_set_pay_by(member_id, date)`, `rpc_freeze`, `rpc_unfreeze`, `rpc_regenerate_card_token(member_id)`, **`get_member_card(token)`** (security definer, executable only by `service_role`, returns only the safe fields listed in §7.4).

**RLS (must):**
- Helper `my_gym_id()` (security definer): returns `gyms.id` where `owner_id = auth.uid()`.
- Every gym table: `gym_id = my_gym_id()` for select/insert/update/delete (payments: no delete, void only).
- Writes denied when `gyms.status <> 'active'` (read-only/suspended).
- The super admin has **no** bypass on gym data: the panel only uses the `admin_*` definer functions (checked by `require_super_admin()`), which return gym name, owner contact, member count and subscription.
- `anon` role has **no** table or RPC access at all.
- The demo gym is read-only for its login (`gym_can_write` excludes `is_demo`); only `npm run demo:setup` fills it.
- File columns may only point into the gym's own folder (`own_file` checks); `gyms.settings` is checked by `valid_gym_settings`. New settings that the daily jobs cast to numbers must be added there.
- After any migration run `npm test`: it fails if a table lacks RLS, anon gains access, or a new definer function was not reviewed.
- The member card page calls the Edge Function **`member-card`** (public, rate-limited) with the token; the function calls `get_member_card(token)` with the service role and returns the data plus short-lived signed URLs for the member photo and receipt images.
- Storage buckets: `logos` (public read), `member-photos`, `payment-proofs`, `expense-receipts` (private, path `gym_id/...`, owner of that gym only).

**Cron (pg_cron, free):**
- 06:30 PKT daily: refresh member statuses, inactive flags, streak resets, overdue invoices.
- 07:00 PKT daily: generate `message_queue` items.
- 00:15 PKT daily: set gyms to read-only if subscription ended; create renewal reminders for gym owners (shown in app + admin).

---

## 11. Auth and Edge Functions

- Supabase Auth: email + password; **"Allow new users to sign up" = OFF**; email confirmations off for admin-created users (`email_confirm: true`).
- `admin-create-gym` (super admin only, service role inside the function): validate input (zod), create auth user with `generateTempPassword()` (12 chars, no ambiguous characters), insert profile (`must_change_password = true`), insert gym with `owner_id`, default plans/templates, return `{ email, tempPassword }` once.
- `admin-reset-password`: new temp password, `must_change_password = true`.
- `member-card` (public): token → member card data (see §7.4, §10).
- Route guards: unauthenticated → `/login`; `must_change_password` → `/change-password`; `setup_done = false` → `/setup`; super admin → `/admin`; owner → `/app`. `/m/:token` and `/get-access` are public.
- Never expose the service role key in the client. Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SALES_WHATSAPP`, `VITE_APP_URL` (used for `{card_link}`); functions use `SUPABASE_SERVICE_ROLE_KEY` secret.

---

## 12. Offline and performance

- PWA: installable, app shell cached, `display: standalone`, theme colour `#35063E`, plum maskable icons.
- Check-ins, new members and payments created offline go to a Dexie queue with a local id; sync on reconnect; show "Offline — 3 items will sync" banner. Server RPCs must be idempotent (client-generated UUIDs).
- Member list cached for scanner lookup by `member_code`.
- Last-seen gym data is saved on the device (`src/lib/persist.ts`, IndexedDB, 7 days): instant reloads and offline viewing. Never saved for the super admin or member cards; wiped on sign-out. Raise `VERSION` there when cached data changes shape.
- Target: first load < 200 KB JS gzip for the login route (code-split by route), Lighthouse PWA + performance ≥ 90 on mid Android.

---

## 13. Coding conventions

- TypeScript strict, no `any`. Generate DB types with `supabase gen types typescript`.
- Data access only through feature `api.ts` hooks (TanStack Query keys `['gym', gymId, 'members', filters]`). Mutations invalidate precisely.
- Forms: react-hook-form + zod; show inline errors; disable submit while pending; optimistic UI only for check-ins.
- Components small and typed; no business logic in JSX; formatting via `lib/format.ts` (`formatRs`, `formatDate`, `daysLeft`).
- All text via i18n keys (`en.json`, `ur.json`), no hard-coded strings.
- Accessibility per §6.8. Mobile-first; test at 360px width.
- Errors: toast with a human message (EN/UR), log to console/Sentry.
- Commit small; one feature per PR/commit; migrations are never edited after being applied — add a new one.

---

## 14. Build order (do it in this order)

**Phase 0 — Foundation**
1. Vite + React + TS + Tailwind + shadcn/ui; fonts; design tokens (light/dark); i18n EN/UR with RTL; PWA.
2. Build the component kit from §6.4 on a `/dev/ui` page first (page removed after approval), matching `docs/design-refs/ref-1` closely. Get approval of the look before screens.
3. Supabase project, migrations for core tables, RLS helpers, storage buckets, seed demo gym.

**Phase 1 — MVP (replace the register)** — acceptance: the owner (or whoever sits at the desk on the owner login) can run a full day without paper, and members receive their card link.
4. Auth: login, forgot/reset, change-password, guards, sign-ups off. `/get-access` page.
5. Super admin: gyms list, create gym + owner (Edge Function), reset password, subscription dates, read-only mode.
6. First-login page and Excel/CSV import.
7. Plans, members (list/profile/add/edit), memberships, freeze.
8. Collect fee (partial payments, methods, screenshot upload, receipt numbering, receipt image + WhatsApp share), payments list, void.
9. Check-in mode (QR + phone digits), attendance log, member QR card share, offline queue.
10. Home dashboard (hero, quick actions, Today list, check-ins, trend, latest payments).
11. Messages queue with wa.me + templates EN/UR + cron generation.
12. Member card page `/m/:token` (phase 1 content) + welcome/receipt messages carrying the link.

**Phase 2 — Growth**
13. Leads + trials; inactive alerts; win-back; birthdays.
14. Insights screen (charts, KPIs), expenses, profit/loss, exports.
15. Trainers (names) + PT packages + commission; workout/diet plans; measurements.
16. Referral tracking (referred_by on member, reward note).
17. Member card page phase 2 content: streak, workout/diet plans, progress, PT sessions left.

**Phase 3 — Premium (later)**
18. Challenges, badges, leaderboard on the member card; class booking; crowd meter; supplement shop/POS; lockers; multi-branch; optional automatic WhatsApp API add-on.

After each step: run typecheck, lint, test the flow on a 360px mobile viewport in both EN and UR, and check RLS with two different owner accounts (gym A must never see gym B) plus an anonymous visitor (must see nothing except a valid member card).

---

## 15. Don'ts

- No public sign-up, no "Create account" link, no social login.
- No staff accounts and no member accounts: one owner login per gym (plus the super admin). Members use the token link only.
- No paid services, no AI APIs, no WhatsApp automation libraries.
- No floats for money. No deleting payments. No hard-coded strings. No colour-only status.
- No lime/neon accents, no coloured dot pills — deep plum only (plus calm status colours as icon + text).
- Don't copy names, photos or data from the reference screenshots; use Gymery content in PKR.
- Don't build phase 2/3 features before phase 1 acceptance.
