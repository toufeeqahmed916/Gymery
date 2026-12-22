import { createBrowserRouter } from 'react-router'

// Every route is code-split (CLAUDE.md §12: login route < 200 KB JS gzip).
// Guards live in features/auth/session.ts (§11):
//   signed out → /login · must_change_password → /change-password
//   super admin → /admin · owner: setup_done=false → /setup, else /app
const session = () => import('@/features/auth/session')

export const router = createBrowserRouter([
  {
    path: '/',
    loader: async () => (await session()).rootLoader(),
  },

  // ---- public
  {
    path: '/login',
    loader: async () => (await session()).guestLoader(),
    lazy: () => import('@/features/auth/LoginPage').then((m) => ({ Component: m.default })),
  },
  {
    path: '/forgot',
    loader: async () => (await session()).guestLoader(),
    lazy: () => import('@/features/auth/ForgotPage').then((m) => ({ Component: m.default })),
  },
  {
    path: '/reset',
    lazy: () => import('@/features/auth/ResetPage').then((m) => ({ Component: m.default })),
  },
  {
    path: '/get-access',
    lazy: () =>
      import('@/features/get-access/GetAccessPage').then((m) => ({ Component: m.default })),
  },

  // ---- signed in
  {
    path: '/change-password',
    loader: async () => (await session()).changePasswordLoader(),
    lazy: () =>
      import('@/features/auth/ChangePasswordPage').then((m) => ({ Component: m.default })),
  },
  {
    path: '/no-gym',
    loader: async () => (await session()).noGymLoader(),
    lazy: () => import('@/features/auth/SignedInPages').then((m) => ({ Component: m.NoGymPage })),
  },
  {
    path: '/setup',
    loader: async () => (await session()).setupLoader(),
    lazy: () => import('@/features/auth/SignedInPages').then((m) => ({ Component: m.SetupPage })),
  },
  {
    path: '/app',
    loader: async () => (await session()).ownerLoader(),
    lazy: () =>
      import('@/features/auth/SignedInPages').then((m) => ({ Component: m.OwnerHomePage })),
  },

  // ---- super admin
  {
    path: '/admin',
    loader: async () => (await session()).adminLoader(),
    lazy: () => import('@/features/admin/AdminLayout').then((m) => ({ Component: m.default })),
    children: [
      {
        index: true,
        lazy: () =>
          import('@/features/admin/AdminHomePage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'gyms/new',
        lazy: () => import('@/features/admin/NewGymPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'gyms/:gymId',
        lazy: () =>
          import('@/features/admin/GymDetailPage').then((m) => ({ Component: m.default })),
      },
    ],
  },

  // ---- development
  {
    path: '/dev/ui',
    lazy: () => import('@/features/dev/UiKitPage').then((m) => ({ Component: m.default })),
  },
  {
    path: '*',
    lazy: () => import('@/components/shared/NotFoundPage').then((m) => ({ Component: m.default })),
  },
])
