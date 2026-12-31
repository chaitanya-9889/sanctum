import { sanitizeText } from '../security/sanitizer'
import { saveSearchIndex } from '../storage/db'
import {
  FolderFileMissingError,
  FolderPermissionError,
  readMountedBookFile,
} from '../storage/folderMount'
import { binaryStorage } from '../storage/opfs'
import type { BookRecord, SearchChunk, SearchIndexEntry } from '../types/book'

export const MAX_INDEXED_CHARS_PER_BOOK = 2_000_000

function normalizeText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

async function extractPdfChunks(
  blob: Blob,
  maxChars: number,
): Promise<SearchChunk[]> {
  const [{ getDocument }, { ensurePdfWorker }] = await Promise.all([
    import('pdfjs-dist'),
    import('../reader/pdfWorker'),
  ])
  ensurePdfWorker()

  const buffer = await blob.arrayBuffer()
  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  })
  const chunks: SearchChunk[] = []
  let totalChars = 0

  try {
    const pdf = await loadingTask.promise
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      if (totalChars >= maxChars) break
      const page = await pdf.getPage(pageNum)
      try {
        const textContent = await page.getTextContent()
        const joined = textContent.items
          .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
          .join(' ')
        const cleaned = normalizeText(joined)
        if (!cleaned) continue
        const remaining = maxChars - totalChars
        const clipped =
          cleaned.length > remaining ? cleaned.slice(0, remaining) : cleaned
        totalChars += clipped.length
        chunks.push({
          index: pageNum - 1,
          label: `Page ${pageNum}`,
          page: pageNum,
          text: clipped,
        })
      } finally {
        page.cleanup()
      }
    }
  } finally {
    await loadingTask.destroy().catch(() => undefined)
  }

  return chunks
}

async function extractFoliateChunks(
  blob: Blob,
  book: BookRecord,
  maxChars: number,
): Promise<SearchChunk[]> {
  const { makeBook } = await import('foliate-js/view.js')
  const file = new File([blob], book.fileName, { type: book.mimeType })
  const foliateBook = await makeBook(file)
  const chunks: SearchChunk[] = []
  let totalChars = 0

  try {
    const sections = foliateBook.sections ?? []
    const tocLabels = new Map<string, string>()
    const walkToc = (
      items: Array<{
        label?: string
        href?: string | null
        subitems?: Array<{ label?: string; href?: string | null }> | null
      }>,
    ) => {
      for (const item of items) {
        if (item.href && item.label) {
          const base = item.href.split('#')[0]
          if (base && !tocLabels.has(base)) {
            tocLabels.set(base, sanitizeText(item.label))
          }
        }
        if (item.subitems) {
          walkToc(item.subitems)
        }
      }
    }
    if (foliateBook.toc) {
      walkToc(foliateBook.toc)
    }

    for (let i = 0; i < sections.length; i += 1) {
      if (totalChars >= maxChars) break
      const section = sections[i]
      if (typeof section.createDocument !== 'function') continue
      try {
        const doc = await section.createDocument()
        const rawText = doc.body?.textContent ?? doc.documentElement?.textContent ?? ''
        const cleaned = normalizeText(rawText)
        if (!cleaned) continue

        const remaining = maxChars - totalChars
        const clipped =
          cleaned.length > remaining ? cleaned.slice(0, remaining) : cleaned
        totalChars += clipped.length

        const href = typeof section.id === 'string' ? section.id : undefined
        const label =
          (href && tocLabels.get(href)) || `Section ${i + 1}`

        chunks.push({
          index: i,
          label,
          href,
          text: clipped,
        })
      } catch {
        // Skip unreadable chapter without aborting entire book index.
      }
    }
  } finally {
    foliateBook.destroy?.()
  }

  return chunks
}

export async function indexSingleBook(
  book: BookRecord,
  maxChars = MAX_INDEXED_CHARS_PER_BOOK,
): Promise<SearchIndexEntry> {
  const blob =
    book.storageType === 'folder'
      ? await readMountedBookFile(book, { requestPermission: false })
      : await binaryStorage.read(book.id)

  if (!blob) {
    throw new Error(`Binary not found for "${book.title}".`)
  }

  const chunks =
    book.format === 'pdf'
      ? await extractPdfChunks(blob, maxChars)
      : await extractFoliateChunks(blob, book, maxChars)

  const entry: SearchIndexEntry = {
    bookId: book.id,
    updatedAt: Date.now(),
    chunkCount: chunks.length,
    chunks,
  }
  await saveSearchIndex(entry)
  return entry
}

export interface BatchIndexProgress {
  current: number
  total: number
  bookTitle: string
  indexedCount: number
  skippedPermission: number
  failedCount: number
}

export async function indexBooksBatch(
  books: BookRecord[],
  onProgress: (progress: BatchIndexProgress) => void,
  shouldCancel: () => boolean,
): Promise<BatchIndexProgress> {
  let indexedCount = 0
  let skippedPermission = 0
  let failedCount = 0

  for (let i = 0; i < books.length; i += 1) {
    if (shouldCancel()) break
    const book = books[i]
    onProgress({
      current: i + 1,
      total: books.length,
      bookTitle: book.title,
      indexedCount,
      skippedPermission,
      failedCount,
    })

    try {
      await indexSingleBook(book)
      indexedCount += 1
    } catch (err: unknown) {
      if (
        err instanceof FolderPermissionError ||
        err instanceof FolderFileMissingError
      ) {
        skippedPermission += 1
      } else {
        failedCount += 1
      }
    }
  }

  const finalState: BatchIndexProgress = {
    current: books.length,
    total: books.length,
    bookTitle: '',
    indexedCount,
    skippedPermission,
    failedCount,
  }
  onProgress(finalState)
  return finalState
}
