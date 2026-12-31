import { sanitizeText } from '../security/sanitizer'
import type {
  ConversionProgress,
  ConversionStats,
  ConverterWorkerRequest,
  ConverterWorkerResponse,
  PdfConversionOptions,
  PdfOutlineEntry,
  RawPdfPage,
  RawTextSpan,
} from './types'

export interface PdfToEpubResult {
  file: File
  blob: Blob
  stats: ConversionStats
  wordCount: number
  chapterCount: number
}

export interface PdfOutlineNode {
  title: string
  items?: PdfOutlineNode[]
}

export function flattenOutline(
  nodes: PdfOutlineNode[] | null | undefined,
  level = 1,
): PdfOutlineEntry[] {
  if (!nodes || nodes.length === 0) return []
  const result: PdfOutlineEntry[] = []
  for (const node of nodes) {
    const title = sanitizeText(node.title)
    if (title) {
      result.push({ title, level })
    }
    if (node.items && node.items.length > 0) {
      result.push(...flattenOutline(node.items, level + 1))
    }
  }
  return result
}

function createAbortError(): Error {
  const err = new Error('Conversion cancelled.')
  err.name = 'AbortError'
  return err
}

function extractTextItemSpan(
  item: unknown,
  pageHeight: number,
): RawTextSpan | null {
  if (!item || typeof item !== 'object') return null
  const record = item as {
    str?: unknown
    transform?: unknown
    width?: unknown
    height?: unknown
    fontName?: unknown
    hasEOL?: unknown
  }
  if (typeof record.str !== 'string') return null
  const normalizedText = record.str
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B\uFEFF]/g, '')
  if (!normalizedText.trim()) return null
  if (!Array.isArray(record.transform) || record.transform.length < 6) {
    return null
  }
  const a = Number(record.transform[0]) || 0
  const b = Number(record.transform[1]) || 0
  const d = Number(record.transform[3]) || 0
  const tx = Number(record.transform[4]) || 0
  const ty = Number(record.transform[5]) || 0

  const fontSize = Math.max(
    4,
    Math.hypot(a, b) || Math.abs(d) || (typeof record.height === 'number' ? record.height : 11),
  )
  const height =
    typeof record.height === 'number' && record.height > 0
      ? record.height
      : fontSize
  const width =
    typeof record.width === 'number' && record.width >= 0 ? record.width : 0

  // Convert PDF bottom-up y into top-down y coordinates for layout analysis.
  const yTop = Math.max(0, pageHeight - ty - fontSize)

  return {
    text: normalizedText,
    x: tx,
    y: yTop,
    width,
    height,
    fontSize,
    fontName: typeof record.fontName === 'string' ? record.fontName : undefined,
    hasEOL: record.hasEOL === true,
  }
}

export async function convertPdfToEpub(
  source: File | Blob,
  titleInput: string,
  authorInput: string,
  options: PdfConversionOptions,
  onProgress?: (progress: ConversionProgress) => void,
  signal?: AbortSignal,
): Promise<PdfToEpubResult> {
  if (signal?.aborted) throw createAbortError()

  const [{ getDocument }, { ensurePdfWorker }] = await Promise.all([
    import('pdfjs-dist'),
    import('../reader/pdfWorker'),
  ])
  ensurePdfWorker()

  const rawBuffer = await source.arrayBuffer()
  if (signal?.aborted) throw createAbortError()

  const loadingTask = getDocument({
    data: new Uint8Array(rawBuffer),
    useSystemFonts: true,
  })

  const pages: RawPdfPage[] = []
  let outline: PdfOutlineEntry[]

  try {
    const pdf = await loadingTask.promise
    try {
      const rawOutline = await pdf.getOutline()
      outline = flattenOutline(rawOutline as PdfOutlineNode[] | null)
    } catch {
      outline = []
    }

    const totalPages = pdf.numPages
    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      if (signal?.aborted) throw createAbortError()
      onProgress?.({
        stage: 'extracting',
        current: pageNum,
        total: totalPages,
        message: `Extracting PDF page ${pageNum} of ${totalPages}…`,
      })

      const page = await pdf.getPage(pageNum)
      try {
        const viewport = page.getViewport({ scale: 1 })
        const content = await page.getTextContent()
        const spans: RawTextSpan[] = []
        for (const item of content.items) {
          const span = extractTextItemSpan(item, viewport.height)
          if (span) spans.push(span)
        }
        pages.push({
          pageNumber: pageNum,
          width: viewport.width,
          height: viewport.height,
          spans,
        })
      } finally {
        page.cleanup()
      }
    }
  } finally {
    await loadingTask.destroy().catch(() => undefined)
  }

  if (signal?.aborted) throw createAbortError()

  const title = sanitizeText(titleInput) || 'Converted PDF'
  const author = sanitizeText(authorInput) || 'Unknown Author'

  return runConverterWorker(
    pages,
    outline,
    title,
    author,
    options,
    onProgress,
    signal,
  )
}

export function runConverterWorker(
  pages: RawPdfPage[],
  outline: PdfOutlineEntry[],
  title: string,
  author: string,
  options: PdfConversionOptions,
  onProgress?: (progress: ConversionProgress) => void,
  signal?: AbortSignal,
): Promise<PdfToEpubResult> {
  if (signal?.aborted) return Promise.reject(createAbortError())

  const worker = new Worker(new URL('./converter.worker.ts', import.meta.url), {
    type: 'module',
  })

  return new Promise<PdfToEpubResult>((resolve, reject) => {
    let settled = false

    const cleanup = () => {
      signal?.removeEventListener('abort', handleAbort)
      worker.terminate()
    }

    const handleAbort = () => {
      if (settled) return
      settled = true
      cleanup()
      reject(createAbortError())
    }

    signal?.addEventListener('abort', handleAbort, { once: true })

    worker.addEventListener('message', (event: MessageEvent<ConverterWorkerResponse>) => {
      if (settled) return
      const msg = event.data
      if (msg.type === 'progress') {
        onProgress?.(msg.progress)
      } else if (msg.type === 'complete') {
        settled = true
        cleanup()
        const bytes = new Uint8Array(msg.buffer)
        const blob = new Blob([bytes], { type: 'application/epub+zip' })
        const file = new File([blob], msg.result.fileName, {
          type: 'application/epub+zip',
        })
        resolve({
          file,
          blob,
          stats: msg.stats,
          wordCount: msg.result.wordCount,
          chapterCount: msg.result.chapterCount,
        })
      } else if (msg.type === 'error') {
        settled = true
        cleanup()
        reject(new Error(msg.message))
      }
    })

    worker.addEventListener('error', (event) => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error(event.message || 'Converter worker crashed.'))
    })

    const request: ConverterWorkerRequest = {
      type: 'convert-pdf',
      pages,
      outline,
      title,
      author,
      options,
    }
    worker.postMessage(request)
  })
}
