import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Matches how long saved data lives (lib/persist.ts), so opening a page offline still finds it.
      gcTime: 7 * 24 * 60 * 60_000,
      retry: (failures) => navigator.onLine && failures < 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      // Offline requests fail fast instead of pausing: saved data stays on screen, and a
      // page with nothing saved says "no internet" rather than loading forever.
      networkMode: 'always',
    },
    mutations: {
      networkMode: 'always',
    },
  },
})
