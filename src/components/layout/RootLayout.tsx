import { useLayoutEffect } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router'

/**
 * Opening another page starts at its top. Back / forward keep the browser's own
 * restored position, and changing only a tab or filter (?tab=) does not move the page.
 */
export function RootLayout() {
  const { pathname } = useLocation()
  const type = useNavigationType()

  useLayoutEffect(() => {
    if (type !== 'POP') window.scrollTo(0, 0)
    // Only a new page counts, not a new query string.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  return <Outlet />
}
