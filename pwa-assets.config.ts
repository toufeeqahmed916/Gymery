import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Generates favicon.ico, PWA icons, maskable + apple-touch icons from public/logo.svg.
// Run: npm run icons
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: {
      ...minimal2023Preset.maskable,
      padding: 0.2,
      resizeOptions: { background: '#6741EE' },
    },
    apple: { ...minimal2023Preset.apple, padding: 0.2, resizeOptions: { background: '#6741EE' } },
  },
  images: ['public/logo.svg'],
})
