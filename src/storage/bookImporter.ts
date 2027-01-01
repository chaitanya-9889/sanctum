import {
  normalizeAuthorName,
  parseFilenameMetadata,
} from '../library/metadataNormalize'
import {
  computeSha256,
  detectDrm,
  sanitizeText,
} from '../security/sanitizer'
import type {
  BookFormat,
  BookRecord,
  ImportItemResult,
  ImportResult,
} from '../types/book'
import type {
  FoliateContributor,
  FoliateLanguageMap,
} from 'foliate-js/view.js'
import {
  extractEpubCoverFallback,
  inspectEpubImages,
} from './coverExtractor'
import {
  deleteBookRecords,
  getBookByHash,
  saveBook,
  updateBookMetadata,
} from './db'
import { binaryStorage } from './opfs'

export const EXTENSION_FORMAT_MAP: Record<string, BookFormat> = {
  '.epub': 'epub',
  '.pdf': 'pdf',
  '.mobi': 'mobi',
  '.azw3': 'azw3',
  '.fb2': 'fb2',
  '.cbz': 'cbz',
}

export const FORMAT_MIME_MAP: Record<BookFormat, string> = {
  epub: 'application/epub+zip',
  pdf: 'application/pdf',
  mobi: 'application/x-mobipocket-ebook',
  azw3: 'application/vnd.amazon.ebook',
  fb2: 'application/x-fictionbook+xml',
  cbz: 'application/vnd.comicbook+zip',
}

const MAX_COVER_BYTES = 3 * 1024 * 1024

export interface ExtractedMetadata {
  title: string
  author: string
  coverDataUrl: string | null
  estimatedMinutes?: number
}

const MIN_ESTIMATED_MINUTES = 5
const MAX_ESTIMATED_MINUTES = 3000

/**
 * Pure heuristic estimating reading minutes for existing or imported books.
 * Technical PDFs average ~2.2 min/page; reflowable books scale by format-adjusted size.
 */
export function estimateReadingMinutes(
  book: Pick<BookRecord, 'format' | 'fileSize' | 'estimatedMinutes'>,
  pageCount?: number,
): number | undefined {
  if (
    typeof book.estimatedMinutes === 'number' &&
    Number.isFinite(book.estimatedMinutes) &&
    book.estimatedMinutes > 0
  ) {
    return Math.round(
      Math.min(MAX_ESTIMATED_MINUTES, Math.max(MIN_ESTIMATED_MINUTES, book.estimatedMinutes)),
    )
  }

  // CBZ archives contain comic images, so byte size does not reflect reading time.
  if (book.format === 'cbz') {
    return undefined
  }

  let raw = 0
  if (book.format === 'pdf' && typeof pageCount === 'number' && pageCount > 0) {
    raw = pageCount * 2.2
  } else {
    const kb = Math.max(1, book.fileSize / 1024)
    switch (book.format) {
      case 'pdf':
        raw = kb / 28
        break
      case 'epub':
        raw = kb / 10
        break
      case 'mobi':
      case 'azw3':
        raw = kb / 12
        break
      case 'fb2':
        raw = kb / 8
        break
    }
  }

  return Math.round(
    Math.min(MAX_ESTIMATED_MINUTES, Math.max(MIN_ESTIMATED_MINUTES, raw)),
  )
}

export type PreparedBookOutcome =
  | {
      ok: true
      format: BookFormat
      mimeType: string
      sha256: string
      safeName: string
      buffer: ArrayBuffer
      metadata: ExtractedMetadata
    }
  | {
      ok: false
      item: ImportItemResult
    }

export function getBookFormat(fileName: string): BookFormat | null {
  const lower = fileName.toLowerCase()
  for (const [ext, format] of Object.entries(EXTENSION_FORMAT_MAP)) {
    if (lower.endsWith(ext)) {
      return format
    }
  }
  return null
}

function stripBookExtension(fileName: string): string {
  return fileName.replace(/\.(?:epub|pdf|mobi|azw3|fb2|cbz)$/i, '').trim()
}

function isRawFilenameTitle(embeddedTitle: string, fileName: string): boolean {
  const cleaned = embeddedTitle.trim()
  if (!cleaned) return true
  const lowerEmbedded = cleaned.toLowerCase()
  const stem = stripBookExtension(fileName)
  const lowerStem = stem.toLowerCase()
  const lowerFileName = fileName.trim().toLowerCase()
  if (lowerEmbedded === lowerStem || lowerEmbedded === lowerFileName) {
    return true
  }
  const normalizedEmbedded = lowerEmbedded.replace(/[-_\s]+/g, ' ').trim()
  const normalizedStem = lowerStem.replace(/[-_\s]+/g, ' ').trim()
  return (
    Boolean(normalizedStem) &&
    normalizedEmbedded === normalizedStem &&
    /[-_]/.test(cleaned)
  )
}

function resolveImportedMetadata(
  rawTitle: string,
  normalizedEmbeddedAuthor: string,
  fileName: string,
): { title: string; author: string } {
  const parsed = parseFilenameMetadata(fileName)
  const cleanedTitle = sanitizeText(rawTitle)
  const title = isRawFilenameTitle(cleanedTitle, fileName)
    ? sanitizeText(parsed.title) || 'Untitled Book'
    : cleanedTitle

  const cleanedAuthor = normalizedEmbeddedAuthor.trim()
  const missingAuthor =
    !cleanedAuthor || cleanedAuthor.toLowerCase() === 'unknown author'
  const author = missingAuthor
    ? sanitizeText(parsed.author ?? '') || 'Unknown Author'
    : cleanedAuthor

  return { title, author }
}

function readLanguageMap(
  value: string | FoliateLanguageMap | undefined,
): string {
  if (!value) return ''
  if (typeof value === 'string') return value
  const preferred = value.en ?? value['en-US'] ?? value['en-GB']
  if (typeof preferred === 'string') return preferred
  const firstKey = Object.keys(value)[0]
  return firstKey ? value[firstKey] : ''
}

function readContributor(contributor: FoliateContributor | undefined): string {
  if (!contributor) return ''
  const formatSingle = (
    item: string | FoliateLanguageMap | { name?: string | FoliateLanguageMap },
  ): string => {
    if (typeof item === 'string') return item
    if ('name' in item && item.name !== undefined) {
      return readLanguageMap(item.name)
    }
    return readLanguageMap(item as FoliateLanguageMap)
  }

  if (Array.isArray(contributor)) {
    return contributor
      .map(formatSingle)
      .map((s) => normalizeAuthorName(sanitizeText(s)))
      .filter(Boolean)
      .join('; ')
  }
  return normalizeAuthorName(sanitizeText(formatSingle(contributor)))
}

async function blobToDataUrl(blob: Blob): Promise<string | null> {
  if (!blob || blob.size === 0 || blob.size > MAX_COVER_BYTES) {
    return null
  }
  if (blob.type && !blob.type.startsWith('image/')) {
    return null
  }
  return new Promise<string | null>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : null)
    }
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })
}

async function extractPdfMetadata(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ExtractedMetadata> {
  // Dynamically load pdfjs-dist only when a PDF is actually imported.
  const [{ getDocument }, { ensurePdfWorker }] = await Promise.all([
    import('pdfjs-dist'),
    import('../reader/pdfWorker'),
  ])
  ensurePdfWorker()
  const loadingTask = getDocument({
    data: new Uint8Array(buffer.slice(0)),
    useSystemFonts: true,
  })
  const pdf = await loadingTask.promise
  try {
    let rawTitle = ''
    let rawAuthor = ''
    try {
      const meta = await pdf.getMetadata()
      if (meta.info && typeof meta.info === 'object') {
        const info = meta.info as Record<string, unknown>
        if (typeof info.Title === 'string') rawTitle = info.Title
        if (typeof info.Author === 'string') rawAuthor = info.Author
      }
    } catch {
      // Fallback to filename when PDF metadata stream is missing or malformed.
    }

    let coverDataUrl: string | null = null
    if (pdf.numPages > 0 && typeof document !== 'undefined') {
      try {
        const page = await pdf.getPage(1)
        const baseViewport = page.getViewport({ scale: 1 })
        const targetWidth = 240
        const scale =
          baseViewport.width > 0 ? targetWidth / baseViewport.width : 0.4
        const viewport = page.getViewport({ scale })
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          await page.render({ canvas, canvasContext: ctx, viewport }).promise
          coverDataUrl = canvas.toDataURL('image/jpeg', 0.8)
        }
        page.cleanup()
      } catch {
        coverDataUrl = null
      }
    }

    const { title, author } = resolveImportedMetadata(
      rawTitle,
      normalizeAuthorName(sanitizeText(rawAuthor)),
      fileName,
    )
    const estimatedMinutes = estimateReadingMinutes(
      { format: 'pdf', fileSize: buffer.byteLength },
      pdf.numPages,
    )
    return { title, author, coverDataUrl, estimatedMinutes }
  } finally {
    await loadingTask.destroy().catch(() => undefined)
  }
}

async function extractFoliateMetadata(
  file: File,
  fileName: string,
  format: BookFormat,
): Promise<ExtractedMetadata> {
  const { makeBook } = await import('foliate-js/view.js')
  const book = await makeBook(file)
  try {
    const rawTitle = readLanguageMap(book.metadata?.title)
    const { title, author } = resolveImportedMetadata(
      rawTitle,
      readContributor(book.metadata?.author),
      fileName,
    )

    let coverDataUrl: string | null = null
    try {
      const coverBlob = await book.getCover?.()
      if (coverBlob) {
        coverDataUrl = await blobToDataUrl(coverBlob)
      }
    } catch {
      coverDataUrl = null
    }

    if (!coverDataUrl?.startsWith('data:image/') && format === 'epub') {
      try {
        coverDataUrl = await extractEpubCoverFallback(file)
      } catch {
        coverDataUrl = null
      }
    }

    const totalSectionBytes =
      book.sections?.reduce(
        (sum, section) =>
          section.linear !== 'no' && (section.size ?? 0) > 0
            ? sum + (section.size ?? 0)
            : sum,
        0,
      ) ?? 0

    // Average ~1,400 bytes of markup per ~200 words (~235 wpm reading pace for technical prose).
    const estimatedMinutes =
      // CBZ sections are images, so their byte size says nothing about words.
      format !== 'cbz' && totalSectionBytes > 0
        ? Math.round(
            Math.min(
              MAX_ESTIMATED_MINUTES,
              Math.max(MIN_ESTIMATED_MINUTES, totalSectionBytes / 1600),
            ),
          )
        : estimateReadingMinutes({ format, fileSize: file.size })

    return { title, author, coverDataUrl, estimatedMinutes }
  } finally {
    book.destroy?.()
  }
}

/**
 * Validates extension, computes SHA-256 hash, deduplicates against sanctum-db
 * and in-batch hashes, checks EPUB DRM, and extracts sanitized metadata + cover.
 */
export async function validateAndExtractBook(
  file: File,
  seenHashes: Set<string>,
  displayName?: string,
): Promise<PreparedBookOutcome> {
  const safeName = sanitizeText(displayName ?? file.name) || 'book'
  const format = getBookFormat(file.name)
  if (!format) {
    return {
      ok: false,
      item: {
        fileName: safeName,
        status: 'unsupported',
        message: 'Unsupported file format.',
      },
    }
  }

  if (file.size === 0) {
    return {
      ok: false,
      item: {
        fileName: safeName,
        status: 'error',
        message: 'File is empty.',
      },
    }
  }

  const buffer = await file.arrayBuffer()
  const sha256 = await computeSha256(buffer)

  if (seenHashes.has(sha256)) {
    return {
      ok: false,
      item: {
        fileName: safeName,
        status: 'duplicate',
        message: 'Duplicate file in import batch.',
      },
    }
  }

  const existing = await getBookByHash(sha256)
  if (existing) {
    seenHashes.add(sha256)
    return {
      ok: false,
      item: {
        fileName: safeName,
        status: 'duplicate',
        message: `Already in library as "${existing.title}".`,
      },
    }
  }

  if (format === 'epub') {
    const hasDrm = await detectDrm(file)
    if (hasDrm) {
      return {
        ok: false,
        item: {
          fileName: safeName,
          status: 'drm',
          message:
            'DRM-protected EPUB skipped (encrypted content or rights.xml detected).',
        },
      }
    }
  }

  const mimeType = FORMAT_MIME_MAP[format]
  const normalizedFile = new File([buffer], file.name, { type: mimeType })
  const metadata =
    format === 'pdf'
      ? await extractPdfMetadata(buffer, file.name)
      : await extractFoliateMetadata(normalizedFile, file.name, format)

  return {
    ok: true,
    format,
    mimeType,
    sha256,
    safeName,
    buffer,
    metadata,
  }
}

export async function importBookFiles(
  fileList: FileList | File[],
  onProgress?: (current: number, total: number, fileName: string) => void,
): Promise<ImportResult> {
  const files = Array.from(fileList)
  const imported: BookRecord[] = []
  const duplicates: string[] = []
  const drmSkipped: string[] = []
  const unsupported: string[] = []
  const errors: Array<{ fileName: string; message: string }> = []
  const items: ImportItemResult[] = []
  const seenHashes = new Set<string>()

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i]
    const safeName = sanitizeText(file.name) || 'book'
    onProgress?.(i + 1, files.length, safeName)

    let createdBookId: string | null = null
    try {
      const outcome = await validateAndExtractBook(file, seenHashes)
      if (!outcome.ok) {
        items.push(outcome.item)
        if (outcome.item.status === 'duplicate') duplicates.push(safeName)
        else if (outcome.item.status === 'drm') drmSkipped.push(safeName)
        else if (outcome.item.status === 'unsupported') unsupported.push(safeName)
        else errors.push({ fileName: safeName, message: outcome.item.message })
        continue
      }

      const bookId = crypto.randomUUID()
      createdBookId = bookId

      const binaryBlob = new Blob([outcome.buffer], { type: outcome.mimeType })
      await binaryStorage.save(bookId, binaryBlob)

      const record: BookRecord = {
        id: bookId,
        sha256: outcome.sha256,
        title: outcome.metadata.title,
        author: outcome.metadata.author,
        format: outcome.format,
        fileSize: file.size,
        fileName: outcome.safeName,
        mimeType: outcome.mimeType,
        coverDataUrl: outcome.metadata.coverDataUrl,
        status: 'want_to_read',
        addedAt: Date.now(),
        lastOpenedAt: null,
        storageType: 'managed',
        estimatedMinutes: outcome.metadata.estimatedMinutes,
      }

      await saveBook(record)
      seenHashes.add(outcome.sha256)
      imported.push(record)
      items.push({
        fileName: outcome.safeName,
        status: 'imported',
        message: `Imported "${record.title}".`,
        book: record,
      })
    } catch (err: unknown) {
      if (createdBookId) {
        await binaryStorage.delete(createdBookId).catch(() => undefined)
        await deleteBookRecords(createdBookId).catch(() => undefined)
      }
      const message =
        err instanceof Error ? err.message : 'Unexpected error during import.'
      errors.push({ fileName: safeName, message })
      items.push({
        fileName: safeName,
        status: 'error',
        message,
      })
    }
  }

  return {
    imported,
    duplicates,
    drmSkipped,
    unsupported,
    errors,
    items,
  }
}

/**
 * Scans existing EPUB library entries lacking a cover thumbnail, runs the
 * universal 6-tier cover extractor, logs filename-only diagnostics when a cover
 * is still missing, and persists newly discovered covers.
 * Safely skips folder-mounted books whose read permission is not granted.
 */
export async function refreshMissingEpubCovers(
  books: BookRecord[],
  readBookBlob: (book: BookRecord) => Promise<Blob | null>,
  onProgress?: (current: number, total: number) => void,
): Promise<{ scanned: number; updated: number }> {
  const candidates = books.filter(
    (book) => book.format === 'epub' && !book.coverDataUrl,
  )
  let updated = 0

  for (let i = 0; i < candidates.length; i += 1) {
    const book = candidates[i]
    onProgress?.(i + 1, candidates.length)
    try {
      const blob = await readBookBlob(book)
      if (!blob) continue
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const coverDataUrl = await extractEpubCoverFallback(bytes)
      if (coverDataUrl) {
        await updateBookMetadata(book.id, { coverDataUrl })
        updated += 1
        console.info('[Sanctum] Cover scan:', {
          title: book.title,
          found: true,
        })
      } else {
        const info = inspectEpubImages(bytes)
        console.info('[Sanctum] Cover scan:', {
          title: book.title,
          found: false,
          imageCountInZip: info.imageCountInZip,
          sampleImageNames: info.sampleImageNames,
        })
      }
    } catch {
      // Skip unreadable or permission-gated folder books without aborting the batch.
    }
  }

  return { scanned: candidates.length, updated }
}
