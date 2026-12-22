import { createBrowserRouter, redirect } from 'react-router'

// Every route is code-split (CLAUDE.md §12: login route < 200 KB JS gzip).
// Phase 3 adds /login, /get-access, /forgot, /reset, /change-password, guards,
// /app (owner), /admin (super admin) and /m/:token (public member card).
export const router = createBrowserRouter([
  {
    path: '/',
    // Until auth exists (Phase 3) the root shows the component kit.
    loader: () => redirect('/dev/ui'),
  },
  {
    path: '/dev/ui',
    lazy: () => import('@/features/dev/UiKitPage').then((m) => ({ Component: m.default })),
  },
  {
    path: '*',
    lazy: () => import('@/components/shared/NotFoundPage').then((m) => ({ Component: m.default })),
  },
])
