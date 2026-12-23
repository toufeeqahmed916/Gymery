import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Self-hosted fonts (work offline) — CLAUDE.md §6.1
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource/noto-nastaliq-urdu/400.css'
import '@fontsource/noto-nastaliq-urdu/600.css'

import '@/styles/globals.css'
import { applyTheme } from '@/hooks/use-theme'
import { i18nReady } from '@/lib/i18n'
import { restoreCache, startSavingCache } from '@/lib/persist'
import { registerServiceWorker, reloadOnMissingChunk } from '@/lib/pwa'
import { App } from './App'
import { createAppRouter } from './router'

applyTheme()
reloadOnMissingChunk()
registerServiceWorker()

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root not found')

const isMemberCard = window.location.pathname.startsWith('/m/')

/** Saved data must be in place before the router runs its guards, but never block the app. */
const restored = isMemberCard
  ? Promise.resolve()
  : Promise.race([restoreCache(), new Promise<void>((done) => setTimeout(done, 1_500))])

void Promise.all([i18nReady, restored]).then(() => {
  if (!isMemberCard) startSavingCache()
  createRoot(root).render(
    <StrictMode>
      <App router={createAppRouter()} />
    </StrictMode>,
  )
})
