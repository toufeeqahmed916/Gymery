import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { RouterProvider, type createBrowserRouter } from 'react-router'
import { queryClient } from '@/lib/query-client'

// Toasts load after first paint so they don't weigh on the login route (§12).
const AppToaster = lazy(() => import('@/components/ui/toaster'))

export function App({ router }: { router: ReturnType<typeof createBrowserRouter> }) {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Suspense fallback={null}>
        <AppToaster />
      </Suspense>
    </QueryClientProvider>
  )
}
