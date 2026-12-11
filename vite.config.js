import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'

// `--mode tauri` builds the desktop app: served from the root, without the service worker,
// into its own folder so the Pages build in dist/ is left alone.
export default defineConfig(({ mode }) => {
  const tauri = mode === 'tauri'
  return {
    base: tauri ? '/' : '/markdown/',
    build: { outDir: tauri ? 'dist-tauri' : 'dist' },
    // Tauri runs the dev server itself: fail rather than move to another port.
    server: { port: 5173, strictPort: true },
    plugins: [
      tailwindcss(),
      react(),
      VitePWA({
        disable: tauri,
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon-180x180.png'],
        manifest: {
          name: 'Markdown メモ',
          short_name: 'メモ',
          description: 'IndexedDB に保存する Markdown メモ帳',
          lang: 'ja',
          start_url: '/markdown/',
          scope: '/markdown/',
          display: 'standalone',
          background_color: '#ffffff',
          theme_color: '#ffffff',
          icons: [
            { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
          // The manual is its own page: never answer its navigation with the app's index.html.
          navigateFallbackDenylist: [/manual\.html$/],
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'google-fonts-stylesheets' },
            },
            {
              urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                cacheableResponse: { statuses: [0, 200] },
                expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
  }
})
