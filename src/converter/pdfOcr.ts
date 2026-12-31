import { sanitizeText } from '../security/sanitizer'
import { resolveOcrLanguageData } from './ocrModelStorage'
import {
  flattenOutline,
  runConverterWorker,
  type PdfOutlineNode,
  type PdfToEpubResult,
} from './pdfToEpub'
import type {
  ConversionProgress,
  PdfConversionOptions,
  PdfOutlineEntry,
  RawPdfPage,
  RawTextSpan,
} from './types'

export interface OcrBbox {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface OcrLineLike {
  text: string
  bbox: OcrBbox
}

export interface OcrParagraphLike {
  lines: OcrLineLike[]
}

export interface OcrBlockLike {
  paragraphs: OcrParagraphLike[]
}

export interface OcrPageLike {
  blocks: OcrBlockLike[] | null
}

const MAX_OCR_DIMENSION_PX = 2400
const DEFAULT_OCR_SCALE = 2.0

function createAbortError(): Error {
  const err = new Error('Conversion cancelled.')
  err.name = 'AbortError'
  return err
}

export function computeOcrRenderScale(
  pageWidth: number,
  pageHeight: number,
): number {
  const maxDim = Math.max(pageWidth, pageHeight, 1)
  const capped = MAX_OCR_DIMENSION_PX / maxDim
  return Math.max(1.0, Math.min(DEFAULT_OCR_SCALE, capped))
}

/**
 * Pure mapper converting Tesseract block/paragraph/line bounding boxes (top-down pixels)
 * into Sanctum RawPdfPage spans (top-down PDF points) for analyzePdfLayout.
 */
export function mapTesseractPageToRawPdfPage(
  pageData: OcrPageLike,
  pageNumber: number,
  pageWidth: number,
  pageHeight: number,
  canvasWidth: number,
  canvasHeight: number,
): RawPdfPage {
  const safeCanvasW = Math.max(1, canvasWidth)
  const safeCanvasH = Math.max(1, canvasHeight)
  const scaleX = pageWidth / safeCanvasW
  const scaleY = pageHeight / safeCanvasH

  const spans: RawTextSpan[] = []

  for (const block of pageData.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        const text = line.text.replace(/\s+/g, ' ').trim()
        if (!text) continue

        const x0 = Math.max(0, line.bbox.x0)
        const y0 = Math.max(0, line.bbox.y0)
        const x1 = Math.max(x0, line.bbox.x1)
        const y1 = Math.max(y0, line.bbox.y1)

        const widthPt = Math.max(0, (x1 - x0) * scaleX)
        const heightPt = Math.max(4, (y1 - y0) * scaleY)
        const fontSizePt = Math.max(5, heightPt * 0.85)

        spans.push({
          text,
          x: x0 * scaleX,
          y: y0 * scaleY,
          width: widthPt,
          height: heightPt,
          fontSize: fontSizePt,
          hasEOL: true,
        })
      }
    }
  }

  return {
    pageNumber,
    width: pageWidth,
    height: pageHeight,
    spans,
  }
}

export async function convertScannedPdfToEpub(
  source: File | Blob,
  titleInput: string,
  authorInput: string,
  options: PdfConversionOptions,
  ocrLang: string,
  onProgress?: (progress: ConversionProgress) => void,
  signal?: AbortSignal,
): Promise<PdfToEpubResult> {
  if (signal?.aborted) throw createAbortError()

  onProgress?.({
    stage: 'ocr',
    current: 0,
    total: 0,
    message: `Loading offline OCR language pack (${ocrLang})…`,
  })

  const langData = await resolveOcrLanguageData(ocrLang)
  if (!langData) {
    throw new Error(
      `No offline OCR model found for "${ocrLang}". Load a local ${ocrLang}.traineddata.gz file first.`,
    )
  }

  if (signal?.aborted) throw createAbortError()

  const [{ createWorker, OEM }, { getDocument }, { ensurePdfWorker }] =
    await Promise.all([
      import('tesseract.js'),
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

  const origin =
    typeof window !== 'undefined' ? window.location.origin : ''
  const workerPath = `${origin}/ocr/worker.min.js`
  const corePath = `${origin}/ocr`

  let ocrWorker: Awaited<ReturnType<typeof createWorker>> | null = null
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

    onProgress?.({
      stage: 'ocr',
      current: 0,
      total: pdf.numPages,
      message: 'Starting local Tesseract WASM worker…',
    })

    ocrWorker = await createWorker(
      [{ code: langData.code, data: langData.data }],
      OEM.LSTM_ONLY,
      {
        workerPath,
        corePath,
        workerBlobURL: false,
        cacheMethod: 'none',
        gzip: true,
      },
    )

    if (signal?.aborted) throw createAbortError()

    const totalPages = pdf.numPages
    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      if (signal?.aborted) throw createAbortError()

      onProgress?.({
        stage: 'ocr',
        current: pageNum,
        total: totalPages,
        message: `Recognizing page ${pageNum} of ${totalPages} (offline OCR)…`,
      })

      const page = await pdf.getPage(pageNum)
      const canvas = document.createElement('canvas')
      try {
        const baseViewport = page.getViewport({ scale: 1 })
        const ocrScale = computeOcrRenderScale(
          baseViewport.width,
          baseViewport.height,
        )
        const viewport = page.getViewport({ scale: ocrScale })
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))

        const context = canvas.getContext('2d')
        if (!context) {
          throw new Error('Could not initialize 2D canvas context for OCR.')
        }

        // Fill white background so transparent vector/scanned layers OCR reliably.
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, canvas.width, canvas.height)

        await page.render({ canvas, canvasContext: context, viewport }).promise
        if (signal?.aborted) throw createAbortError()

        const recognized = await ocrWorker.recognize(
          canvas,
          {},
          { blocks: true, text: true },
        )

        pages.push(
          mapTesseractPageToRawPdfPage(
            recognized.data,
            pageNum,
            baseViewport.width,
            baseViewport.height,
            canvas.width,
            canvas.height,
          ),
        )
      } finally {
        canvas.width = 0
        canvas.height = 0
        page.cleanup()
      }
    }
  } finally {
    if (ocrWorker) {
      await ocrWorker.terminate().catch(() => undefined)
    }
    await loadingTask.destroy().catch(() => undefined)
  }

  if (signal?.aborted) throw createAbortError()

  const title = sanitizeText(titleInput) || 'Scanned PDF'
  const author = sanitizeText(authorInput) || 'Unknown Author'

  const result = await runConverterWorker(
    pages,
    outline,
    title,
    author,
    options,
    onProgress,
    signal,
  )

  return {
    ...result,
    stats: {
      ...result.stats,
      ocrPagesProcessed: pages.length,
    },
  }
}
