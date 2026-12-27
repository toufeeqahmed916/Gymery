import { createBrowserRouter, redirect, type RouteObject } from 'react-router'
import { RootLayout } from '@/components/layout/RootLayout'
import { RouteError } from '@/components/shared/RouteError'
import { SESSION_KEY } from '@/lib/persist'

// Every route is code-split (CLAUDE.md §12: login route < 200 KB JS gzip).
// Guards live in features/auth/session.ts (§11):
//   signed out → /login · must_change_password → /change-password
//   super admin → /admin · owner: setup_done=false → /setup, else /app
const session = () => import('@/features/auth/session')

/**
 * No saved session and no reset/recovery token in the URL: surely signed out, so the
 * login page can open without waiting for supabase-js.
 */
const signedOut = () =>
  !!SESSION_KEY &&
  !localStorage.getItem(SESSION_KEY) &&
  !/access_token|error_code|code=/.test(window.location.hash + window.location.search)

const routes: RouteObject[] = [
  {
    path: '/',
    loader: async () => (signedOut() ? redirect('/login') : (await session()).rootLoader()),
  },

  // ---- public
  {
    path: '/login',
    loader: async () => (signedOut() ? null : (await session()).guestLoader()),
    lazy: () => import('@/features/auth/LoginPage').then((m) => ({ Component: m.default })),
  },
  {
    path: '/forgot',
    loader: async () => (signedOut() ? null : (await session()).guestLoader()),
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

  {
    // member card link (§7.4): no login, no Supabase session
    path: '/m/:token',
    lazy: () =>
      import('@/features/member-card/MemberCardPage').then((m) => ({ Component: m.default })),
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
    id: 'setup',
    path: '/setup',
    loader: async () => (await session()).setupLoader(),
    lazy: () => import('@/features/setup/SetupPage').then((m) => ({ Component: m.default })),
  },

  // ---- owner app (§7.2)
  {
    id: 'app',
    path: '/app',
    loader: async () => (await session()).ownerLoader(),
    lazy: () => import('@/components/layout/AppShell').then((m) => ({ Component: m.default })),
    children: [
      {
        index: true,
        lazy: () => import('@/features/home/HomePage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'members',
        lazy: () =>
          import('@/features/members/MembersPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'members/new',
        lazy: () =>
          import('@/features/members/AddMemberPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'members/import',
        lazy: () => import('@/features/members/ImportPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'members/:memberId',
        lazy: () =>
          import('@/features/members/MemberProfilePage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'members/:memberId/edit',
        lazy: () =>
          import('@/features/members/EditMemberPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'fee',
        lazy: () =>
          import('@/features/payments/CollectFeePage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'payments',
        lazy: () =>
          import('@/features/payments/PaymentsPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'checkin',
        lazy: () =>
          import('@/features/attendance/CheckinPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'attendance',
        lazy: () =>
          import('@/features/attendance/AttendancePage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'qr-cards',
        lazy: () =>
          import('@/features/attendance/QrCardsPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'plans',
        lazy: () => import('@/features/plans/PlansPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'insights',
        lazy: () =>
          import('@/features/insights/InsightsPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'messages',
        lazy: () =>
          import('@/features/messages/MessagesPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'settings',
        lazy: () =>
          import('@/features/settings/SettingsPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'leads',
        lazy: () => import('@/features/leads/LeadsPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'expenses',
        lazy: () =>
          import('@/features/expenses/ExpensesPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'expenses/new',
        lazy: () =>
          import('@/features/expenses/AddExpensePage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'trainers',
        lazy: () =>
          import('@/features/trainers/TrainersPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'more',
        lazy: () => import('@/features/settings/MorePage').then((m) => ({ Component: m.default })),
      },
    ],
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
        path: 'clients/new',
        lazy: () =>
          import('@/features/admin/ClientFormPage').then((m) => ({ Component: m.default })),
      },
      {
        path: 'clients/:requestId',
        lazy: () =>
          import('@/features/admin/ClientFormPage').then((m) => ({ Component: m.default })),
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
]

let router: ReturnType<typeof createBrowserRouter> | undefined

/** Created by main.tsx once saved data is restored: creating it starts the guards. */
export function createAppRouter() {
  router = createBrowserRouter([
    {
      element: <RootLayout />,
      errorElement: <RouteError />,
      hydrateFallbackElement: <></>,
      children: routes,
    },
  ])
  return router
}

/** Runs the guards again, e.g. when the gym's status changed since the last visit. */
export function rerunGuards() {
  void router?.revalidate()
}
