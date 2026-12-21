# Gymery

Gym management for small and mid-size gyms in Pakistan — members, fees, QR check-in and WhatsApp reminders on one phone, in English and Urdu.

- Product spec: [CLAUDE.md](CLAUDE.md)
- Build plan: [docs/ROADMAP.md](docs/ROADMAP.md)
- Design references: [docs/design-refs/](docs/design-refs)

## Run locally

Requires Node 22+.

```bash
npm install
cp .env.example .env.local   # fill in later (Supabase arrives in Phase 2)
npm run dev                  # http://localhost:5173
```

## Scripts

| Script              | What it does                                           |
| ------------------- | ------------------------------------------------------ |
| `npm run dev`       | Vite dev server                                        |
| `npm run build`     | Typecheck + production build (with PWA service worker) |
| `npm run preview`   | Serve the production build                             |
| `npm run typecheck` | TypeScript (strict)                                    |
| `npm run lint`      | oxlint                                                 |
| `npm run format`    | Prettier (+ Tailwind class sorting)                    |
| `npm run icons`     | Regenerate PWA icons/favicons from `public/logo.svg`   |

## Stack

Vite · React 19 · TypeScript (strict) · Tailwind CSS v4 · shadcn/ui · React Router · TanStack Query · react-hook-form + zod · react-i18next (EN + UR/RTL) · date-fns (Asia/Karachi) · Recharts · Framer Motion · Dexie · vite-plugin-pwa · Supabase.
