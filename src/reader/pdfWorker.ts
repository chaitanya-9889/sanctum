import { GlobalWorkerOptions } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

let configured = false

export function ensurePdfWorker(): void {
  if (configured) return
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  configured = true
}
