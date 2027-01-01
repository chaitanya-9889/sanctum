export type BookFormat = 'epub' | 'pdf' | 'mobi' | 'azw3' | 'fb2' | 'cbz'

export type BookStatus = 'want_to_read' | 'reading' | 'finished' | 'paused'

export type BookStorageType = 'managed' | 'folder'

export interface BookRecord {
  id: string
  sha256: string
  title: string
  author: string
  format: BookFormat
  fileSize: number
  fileName: string
  mimeType: string
  coverDataUrl: string | null
  status: BookStatus
  addedAt: number
  lastOpenedAt: number | null
  finishedAt?: number
  storageType?: BookStorageType
  folderId?: string
  relativePath?: string
  shelves?: string[]
  tags?: string[]
  seriesName?: string
  seriesIndex?: number
  description?: string
  estimatedMinutes?: number
}

export interface BookMetadataPatch {
  title?: string
  author?: string
  status?: BookStatus
  seriesName?: string
  seriesIndex?: number
  shelves?: string[]
  tags?: string[]
  description?: string
  estimatedMinutes?: number
  coverDataUrl?: string | null
  finishedAt?: number | undefined
}

export interface ShelfRecord {
  id: string
  name: string
  createdAt: number
}

export type ReaderTheme = 'dark' | 'sepia' | 'light' | 'midnight'
export type ReaderFontFamily = 'serif' | 'literary' | 'sans' | 'mono'
export type ReaderTextAlign = 'left' | 'justify'
export type ReaderFlow = 'paginated' | 'scrolled'
export type PdfTheme = 'original' | 'sepia' | 'dark'

export interface ReaderPreferences {
  theme: ReaderTheme
  followAppTheme?: boolean
  fontFamily: ReaderFontFamily
  fontSize: number
  lineHeight: number
  maxWidth: number
  textAlign: ReaderTextAlign
  hyphenate: boolean
  flow: ReaderFlow
  visualSafeDark: boolean
  pdfTheme: PdfTheme
}

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  theme: 'dark',
  followAppTheme: true,
  fontFamily: 'literary',
  fontSize: 105,
  lineHeight: 1.65,
  maxWidth: 740,
  textAlign: 'left',
  hyphenate: true,
  flow: 'paginated',
  visualSafeDark: true,
  pdfTheme: 'original',
}

export interface MountedFolderRecord {
  id: string
  name: string
  handle: FileSystemDirectoryHandle
  mountedAt: number
  lastScannedAt: number
  bookCount: number
}

export interface ReadingProgress {
  bookId: string
  format: BookFormat
  cfi?: string
  location?: string | number
  page?: number
  totalPages?: number
  fraction: number
  updatedAt: number
}

export type AnnotationType = 'highlight' | 'bookmark' | 'note'
export type HighlightColor = 'amber' | 'emerald' | 'sky' | 'rose'

export interface AnnotationRecord {
  id: string
  bookId: string
  type: AnnotationType
  color?: HighlightColor
  cfi?: string
  page?: number
  chapterTitle?: string
  quote: string
  note?: string
  locator?: string
  createdAt: number
  updatedAt: number
}

export interface SearchChunk {
  index: number
  label: string
  href?: string
  page?: number
  text: string
}

export interface SearchIndexEntry {
  bookId: string
  updatedAt: number
  chunkCount: number
  chunks: SearchChunk[]
}

export interface PendingJumpTarget {
  cfi?: string
  href?: string
  page?: number
  query?: string
}

export interface SettingRecord {
  key: string
  value: unknown
}

export interface BookBlobRecord {
  bookId: string
  blob: Blob
  updatedAt: number
}

export interface ImportItemResult {
  fileName: string
  status: 'imported' | 'duplicate' | 'drm' | 'unsupported' | 'error'
  message: string
  book?: BookRecord
}

export interface ImportResult {
  imported: BookRecord[]
  duplicates: string[]
  drmSkipped: string[]
  unsupported: string[]
  errors: Array<{ fileName: string; message: string }>
  items: ImportItemResult[]
}

export interface FolderScanResult extends ImportResult {
  folder: MountedFolderRecord
  added: BookRecord[]
  removedCount: number
}

export type StorageBackend = 'opfs' | 'indexeddb'

export interface StorageStatus {
  usage: number
  quota: number
  persisted: boolean
  backend: StorageBackend
}

export interface TocItem {
  label: string
  href: string
  subitems?: TocItem[] | null
}

export const SUPPORTED_FORMATS: readonly BookFormat[] = [
  'epub',
  'pdf',
  'mobi',
  'azw3',
  'fb2',
  'cbz',
]

export const SUPPORTED_EXTENSIONS: readonly string[] = [
  '.epub',
  '.pdf',
  '.mobi',
  '.azw3',
  '.fb2',
  '.cbz',
]
