import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// On Vercel: member card links use the live address by themselves (VITE_APP_URL can still
// override it), and a missing key stops the build instead of publishing a broken app.
if (process.env.VERCEL) {
  const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_SALES_WHATSAPP'].filter(
    (key) => !process.env[key],
  )
  if (missing.length) {
    throw new Error(`Add in Vercel → Settings → Environment Variables: ${missing.join(', ')}`)
  }
  const live = process.env.VERCEL_PROJECT_PRODUCTION_URL
  if (live) process.env.VITE_APP_URL ||= `https://${live}`
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // src/lib/pwa.ts registers it (never on member card links)
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Gymery',
        short_name: 'Gymery',
        description: "Your gym's fees, members and growth on one phone.",
        theme_color: '#35063E',
        background_color: '#F7F4F8',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Not downloaded up front: Excel and PDF tools (fetched when first used, then kept,
        // see below), logo files for sharing, optional jsPDF parts the app never uses, and font subsets nobody needs
        globIgnores: [
          'brand/**',
          '**/{xlsx,jspdf*,html2canvas,purify.es,index.es}-*.js',
          '**/*vietnamese*',
        ],
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(xlsx|jspdf)[^/]*\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'export-tools', expiration: { maxEntries: 4 } },
          },
          {
            // Gym logos are public files: keep them for offline use
            urlPattern: /\/storage\/v1\/object\/public\/logos\//,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'gym-logos',
              expiration: { maxEntries: 20 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
