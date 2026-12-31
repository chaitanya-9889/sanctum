export type ContentBlockType =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'p'
  | 'blockquote'
  | 'pre'
  | 'hr'
  | 'html'

export interface ContentBlock {
  type: ContentBlockType
  text?: string
  html?: string
}

export interface EpubChapterInput {
  id: string
  title: string
  xhtmlBody?: string
  blocks?: ContentBlock[]
}

export interface EpubImageAsset {
  id: string
  filename: string
  mediaType: string
  data: Uint8Array
}

export interface EpubBuildOptions {
  title: string
  author: string
  language?: string
  description?: string
  identifier?: string
  chapters: EpubChapterInput[]
  images?: EpubImageAsset[]
  coverImageId?: string
}

export interface EpubBuildResult {
  bytes: Uint8Array
  fileName: string
  chapterCount: number
  wordCount: number
}

export interface RawTextSpan {
  text: string
  x: number
  y: number
  width: number
  height: number
  fontSize: number
  fontName?: string
  hasEOL?: boolean
}

export interface RawPdfPage {
  pageNumber: number
  width: number
  height: number
  spans: RawTextSpan[]
}

export interface PdfOutlineEntry {
  title: string
  level: number
  pageNumber?: number
}

export interface PdfConversionOptions {
  stripHeadersFooters: boolean
  detectMultiColumn: boolean
  repairHyphenation: boolean
  splitChaptersByHeadings: boolean
}

export const DEFAULT_PDF_CONVERSION_OPTIONS: PdfConversionOptions = {
  stripHeadersFooters: true,
  detectMultiColumn: true,
  repairHyphenation: true,
  splitChaptersByHeadings: true,
}

export interface ConversionStats {
  pagesProcessed: number
  bodyFontSizePt: number
  headersFootersStripped: number
  multiColumnPagesDetected: number
  hyphensRepaired: number
  chaptersDetected: number
  paragraphsReconstructed: number
  avgCharsPerPage: number
  isLikelyScanned: boolean
  ocrPagesProcessed?: number
  elapsedMs: number
}

export type ConversionStage =
  | 'extracting'
  | 'ocr'
  | 'analyzing'
  | 'packaging'
  | 'done'

export interface ConversionProgress {
  stage: ConversionStage
  current: number
  total: number
  message: string
}

export interface ConverterWorkerRequest {
  type: 'convert-pdf'
  pages: RawPdfPage[]
  outline: PdfOutlineEntry[]
  title: string
  author: string
  options: PdfConversionOptions
}

export type ConverterWorkerResponse =
  | {
      type: 'progress'
      progress: ConversionProgress
    }
  | {
      type: 'complete'
      result: EpubBuildResult
      stats: ConversionStats
      buffer: ArrayBuffer
    }
  | {
      type: 'error'
      message: string
    }
