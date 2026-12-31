import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const FOLIATE_VIEW_PATH = fileURLToPath(
  new URL('./src/vendor/foliate-js/view.js', import.meta.url),
)
const FOLIATE_OVERLAYER_PATH = fileURLToPath(
  new URL('./src/vendor/foliate-js/overlayer.js', import.meta.url),
)
const FOLIATE_PDF_STUB_PATH = fileURLToPath(
  new URL('./src/reader/foliatePdfStub.ts', import.meta.url),
)

export default defineConfig({
  resolve: {
    alias: [
      { find: 'foliate-js/view.js', replacement: FOLIATE_VIEW_PATH },
      { find: 'foliate-js/overlayer.js', replacement: FOLIATE_OVERLAYER_PATH },
    ],
  },
  plugins: [
    {
      name: 'sanctum-foliate-pdf-stub',
      enforce: 'pre',
      resolveId(source: string, importer?: string) {
        if (
          source === './pdf.js' &&
          importer &&
          importer.replace(/\\/g, '/').endsWith('/src/vendor/foliate-js/view.js')
        ) {
          return FOLIATE_PDF_STUB_PATH
        }
        return null
      },
    },
    react(),
  ],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    restoreMocks: true,
  },
})
