import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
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

const OCR_ASSET_SOURCES: Readonly<Record<string, string>> = {
  'worker.min.js': fileURLToPath(
    new URL('./node_modules/tesseract.js/dist/worker.min.js', import.meta.url),
  ),
  'tesseract-core-lstm.wasm.js': fileURLToPath(
    new URL(
      './node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
      import.meta.url,
    ),
  ),
  'tesseract-core-simd-lstm.wasm.js': fileURLToPath(
    new URL(
      './node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
      import.meta.url,
    ),
  ),
  'tesseract-core-relaxedsimd-lstm.wasm.js': fileURLToPath(
    new URL(
      './node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
      import.meta.url,
    ),
  ),
}

function neutralizeTesseractCdnDefaults(source: string): string {
  return source
    .replace(
      '`https://cdn.jsdelivr.net/npm/tesseract.js@v${version}/dist/worker.min.js`',
      '"/ocr/worker.min.js"',
    )
    .replace(
      '"https://cdn.jsdelivr.net/npm/tesseract.js@v".concat(c,"/dist/worker.min.js")',
      '"/ocr/worker.min.js"',
    )
    .replace(
      '"https://cdn.jsdelivr.net/npm/@tesseract.js-data/".concat(i,m?"/4.0.0_best_int":"/4.0.0")',
      '"/ocr"',
    )
    .replace(
      '"https://cdn.jsdelivr.net/npm/tesseract.js-core@v".concat(h.substring(1))',
      '"/ocr"',
    )
}

function readOcrAsset(fileName: string): string | null {
  const sourcePath = OCR_ASSET_SOURCES[fileName]
  if (!sourcePath || !existsSync(sourcePath)) return null
  const raw = readFileSync(sourcePath, 'utf8')
  return fileName === 'worker.min.js'
    ? neutralizeTesseractCdnDefaults(raw)
    : raw
}

function sanctumOcrAssetsPlugin(): Plugin {
  return {
    name: 'sanctum-self-hosted-ocr-assets',
    enforce: 'pre',
    transform(code, id) {
      const normalized = id.replace(/\\/g, '/')
      if (
        normalized.endsWith('/node_modules/tesseract.js/dist/tesseract.esm.min.js') ||
        normalized.endsWith('/node_modules/tesseract.js/src/worker/browser/defaultOptions.js')
      ) {
        return {
          code: neutralizeTesseractCdnDefaults(code),
          map: null,
        }
      }
      return null
    },
    configureServer(server) {
      server.middlewares.use('/ocr/', (req, res, next) => {
        const cleanPath = (req.url ?? '').split('?')[0].replace(/^\/+/, '')
        if (!cleanPath || !(cleanPath in OCR_ASSET_SOURCES)) {
          next()
          return
        }
        const content = readOcrAsset(cleanPath)
        if (!content) {
          next()
          return
        }
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
        res.setHeader('Cache-Control', 'public, max-age=3600')
        res.end(content)
      })
    },
    writeBundle(options) {
      const outDir = options.dir || 'dist'
      const ocrOutDir = join(outDir, 'ocr')
      mkdirSync(ocrOutDir, { recursive: true })
      for (const fileName of Object.keys(OCR_ASSET_SOURCES)) {
        const content = readOcrAsset(fileName)
        if (content) {
          writeFileSync(join(ocrOutDir, fileName), content, 'utf8')
        }
      }
    },
  }
}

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
    sanctumOcrAssetsPlugin(),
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
        globIgnores: ['ocr/**', 'dict/**', '_headers'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /\/ocr\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'sanctum-ocr-assets',
              expiration: {
                maxEntries: 16,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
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
