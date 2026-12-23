/**
 * Installs the offline app shell. Not on member card links (§7.4): a member opening
 * their card must not download the whole owner app.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  if (window.location.pathname.startsWith('/m/')) return
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        // The desk phone may keep the app open for days: look for updates when it wakes up.
        let last = Date.now()
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible' || Date.now() - last < 60 * 60_000) return
          last = Date.now()
          reg.update().catch(() => {})
        })
      })
      .catch((err: unknown) => console.warn('service worker', err))
  })
}

/**
 * After a new version is deployed, an app left open may ask for a page file that no
 * longer exists. Reload once to pick up the new version.
 */
export function reloadOnMissingChunk() {
  const KEY = 'gymery.reloadedAt'
  window.addEventListener('vite:preloadError', (event) => {
    const last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (!navigator.onLine || Date.now() - last < 60_000) return
    sessionStorage.setItem(KEY, String(Date.now()))
    event.preventDefault()
    window.location.reload()
  })
}
