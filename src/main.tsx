import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Self-hosted fonts (work offline) — CLAUDE.md §6.1
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource/noto-nastaliq-urdu/400.css'
import '@fontsource/noto-nastaliq-urdu/600.css'

import '@/styles/globals.css'
import '@/lib/i18n'
import { applyTheme } from '@/hooks/use-theme'
import { App } from './App'

applyTheme()

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root not found')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
