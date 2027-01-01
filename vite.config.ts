import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' blob:",
  "img-src 'self' blob: data:",
  "font-src 'self' blob: data:",
  "media-src 'self' blob:",
  "connect-src 'self' blob: data: https: http://localhost:* http://127.0.0.1:*",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "form-action 'none'",
  "base-uri 'self'",
].join('; ')

const FOLIATE_VIEW_PATH = fileURLToPath(
  new URL('./src/vendor/foliate-js/view.js', import.meta.url),
)
const FOLIATE_OVERLAYER_PATH = fileURLToPath(
  new URL('./src/vendor/foliate-js/overlayer.js', import.meta.url),
)
const FOLIATE_PDF_STUB_PATH = fileURLToPath(
  new URL('./src/reader/foliatePdfStub.ts', import.meta.url),
)

function foliatePdfStubPlugin(): Plugin {
  return {
    name: 'sanctum-foliate-pdf-stub',
    enforce: 'pre',
    resolveId(source, importer) {
      if (
        source === './pdf.js' &&
        importer &&
        importer.replace(/\\/g, '/').endsWith('/src/vendor/foliate-js/view.js')
      ) {
        return FOLIATE_PDF_STUB_PATH
      }
      return null
    },
  }
}

function sanctumCspPlugin(): Plugin {
  return {
    name: 'sanctum-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const metaTag = `    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />\n`
      return html.replace('</head>', `${metaTag}  </head>`)
    },
  }
}

export default defineConfig({
  resolve: {
    alias: [
      { find: 'foliate-js/view.js', replacement: FOLIATE_VIEW_PATH },
      { find: 'foliate-js/overlayer.js', replacement: FOLIATE_OVERLAYER_PATH },
    ],
  },
  devtools: {
    apply: 'serve',
  },
  plugins: [
    foliatePdfStubPlugin(),
    react(),
    tailwindcss(),
    sanctumCspPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      injectRegister: 'script',
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,svg,mjs,wasm}'],
        globIgnores: ['dict/**', '_headers'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /\/dict\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'sanctum-dict-assets',
              expiration: {
                maxEntries: 800,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    target: 'es2022',
  },
  worker: {
    format: 'es',
  },
})
