import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// The maskable and Apple icons are padded: fill the padding with the icon's own background.
const background = '#0b2a35'

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background } },
  },
  images: ['public/favicon.svg'],
})
