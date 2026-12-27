# Supabase setup (free plan)

Everything the database needs is in `supabase/migrations/` (run in file-name order).
You do this once. Takes ~15 minutes.

## 1. Create the project

1. <https://supabase.com/dashboard> → **New project**.
2. Name `gymery`, a strong database password (save it in your password manager),
   region **South Asia (Mumbai)** — closest to Pakistan. Free plan.

## 2. Auth settings (dashboard)

- **Authentication → Sign In / Providers → Email**: keep Email enabled,
  turn **"Allow new users to sign up" OFF**, turn **"Confirm email" OFF**.
- **Authentication → URL Configuration**: Site URL `http://localhost:5173`
  (change to the Vercel URL in Phase 9), add redirect URL `http://localhost:5173/reset`.
- Disable every other provider (Google, etc.). No social login.

## 3. Keys → `.env.local`

Copy `.env.example` to `.env.local` and fill it from **Project Settings → API**:

| Variable                                   | Where                                                                       |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`                        | Project URL                                                                 |
| `VITE_SUPABASE_ANON_KEY`                   | `anon` / publishable key                                                    |
| `SUPABASE_SERVICE_ROLE_KEY`                | `service_role` / secret key — **scripts only, never `VITE_`, never commit** |
| `VITE_SALES_WHATSAPP`                      | your WhatsApp number, e.g. `923001234567`                                   |
| `DEMO_OWNER_EMAIL` / `DEMO_OWNER_PASSWORD` | login you will use to show the demo gym                                     |

`.env.local` is git-ignored.

## 4. Push the database

Install the Supabase CLI once (Windows, via Scoop):

```powershell
scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
scoop install supabase
```

Then, from the project folder:

```powershell
supabase login
supabase link --project-ref YOUR_PROJECT_REF
npm run db:push
npm run db:types
```

`YOUR_PROJECT_REF` is the id in the dashboard URL (`/project/<ref>`).
`db:types` writes `src/types/database.ts`.

**No CLI?** Open **SQL Editor** and run each file of `supabase/migrations/` in
order (0100 → 1200 …), one at a time. New phases add new files:
run only the new ones, never a file again.

`pg_cron` is enabled by migration `0600`. If it fails, enable it in
**Database → Extensions → pg_cron** and run that file again.

`src/types/database.ts` is kept by hand until the CLI is installed; `db:types`
then replaces it with the generated version (same shape).

## 4b. Edge Functions (Phase 3)

The super admin panel uses two server functions (they hold the service role key,
which must never be in the browser):

| Function                        | File                                               |
| ------------------------------- | -------------------------------------------------- |
| `admin-create-gym`              | `supabase/functions/admin-create-gym/index.ts`     |
| `admin-reset-password`          | `supabase/functions/admin-reset-password/index.ts` |
| `member-card` (Phase 7, public) | `supabase/functions/member-card/index.ts`          |

**Dashboard (no CLI):** **Edge Functions → Deploy a new function → Via Editor**.
Name it exactly as in the table, replace the sample code with the whole file,
click **Deploy**. Then open the function → **Details** and turn **"Verify JWT"
OFF** (the admin functions check the caller is the super admin themselves; `member-card`
is public and only answers a valid card token). Repeat for each function.

**CLI:** `supabase functions deploy admin-create-gym` and
`supabase functions deploy admin-reset-password` (`config.toml` already turns
JWT verification off for both).

Nothing else to set: Supabase gives functions `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` automatically.

## 5. Your super admin login

1. **Authentication → Users → Add user → Create new user**: your email + a strong
   password, tick **Auto confirm user**.
2. `npm run admin:promote -- --email you@example.com`

## 6. Demo gym (for sales demos)

```powershell
npm run demo:setup
```

Creates the demo owner login + gym `demo` with 28 sample members. Re-run any
time to reset the demo data.

## 7. Weekly backup (free plan has no automatic backups)

```powershell
npm run backup
```

Writes every table and the login emails into `backups/YYYY-MM-DD/`, and photos, logos
and payment screenshots into `backups/files/` (only new or changed ones download).
The folder is git-ignored and contains member data: copy it somewhere private. For a full SQL dump:
`supabase db dump --linked -f backups/schema.sql` and
`supabase db dump --linked --data-only -f backups/data.sql`.

## Checking the SQL without a project

`npm run db:test` runs every migration in an in-memory Postgres (PGlite) and
checks RLS isolation between two gyms, anonymous access, receipts, renewals,
freeze, check-in, read-only gyms, the member card and the daily jobs.

## Rules

- Migrations are never edited after being pushed — add a new file.
- The service role key lives only in `.env.local` and Edge Function secrets.
