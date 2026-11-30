import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const BUILD_VERSION = Date.now().toString(36)

function cacheBustHtmlPlugin(): Plugin {
  return {
    name: 'kf-cache-bust-html',
    transformIndexHtml(html) {
      return html
        .replace(/href="([^"]*favicon\.svg)"/g, `href="$1?v=${BUILD_VERSION}"`)
        .replace(/href="([^"]*icon-180\.png)"/g, `href="$1?v=${BUILD_VERSION}"`)
        .replace(/href="([^"]*manifest\.webmanifest)"/g, `href="$1?v=${BUILD_VERSION}"`)
        .replace(/src="([^"]*registerSW\.js)"/g, `src="$1?v=${BUILD_VERSION}"`)
    },
  }
}

export default defineConfig({
  base: '/finanzas/',
  define: {
    __APP_VERSION__: JSON.stringify(BUILD_VERSION),
  },
  build: {
    outDir: '../deploy',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks: {
          xlsx: ['xlsx'],
          sweetalert2: ['sweetalert2'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/finanzas/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  plugins: [
    cacheBustHtmlPlugin(),
    VitePWA({
      selfDestroying: true,
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'icons/icon-180.png'],
      manifest: {
        name: 'KevFinanzas',
        short_name: 'KevFinanzas',
        description:
          'Control personal de ingresos, egresos y gastos hormiga. Mobile-first, privado y multi-perfil.',
        lang: 'es',
        dir: 'ltr',
        theme_color: '#0F172A',
        background_color: '#0F172A',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/finanzas/',
        start_url: '/finanzas/',
        categories: ['finance', 'productivity'],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: '/finanzas/index.html',
        navigateFallbackDenylist: [/^\/finanzas\/api\//, /^\/finanzas\/uploads\//],
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: /\/finanzas\/api\//,
            handler: 'NetworkOnly',
            method: 'GET',
          },
        ],
      },
    }),
  ],
})
