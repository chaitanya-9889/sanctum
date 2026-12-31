import { sanitizeText } from '../security/sanitizer'
import type {
  OpdsCatalogKind,
  OpdsCatalogRecord,
  OpdsFeedPage,
} from '../types/study'
import { parseCatalogResponse, validateCatalogUrl } from './opdsParser'

const MAX_DOWNLOAD_BYTES = 250 * 1024 * 1024
const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024

export const BUILT_IN_OPDS_CATALOGS: readonly OpdsCatalogRecord[] = [
  {
    id: 'builtin-gutendex',
    name: 'Project Gutenberg (CORS-Ready Catalog)',
    url: 'https://gutendex.com/books/',
    description: 'Public-domain classics via Gutendex JSON API (direct browser access).',
    kind: 'gutendex',
    isBuiltIn: true,
    createdAt: 0,
  },
  {
    id: 'builtin-oapen',
    name: 'OAPEN Open Access Academic Books (OPDS)',
    url: 'https://library.oapen.org/opds',
    description: 'Peer-reviewed open-access academic books and monographs.',
    kind: 'opds',
    isBuiltIn: true,
    createdAt: 0,
  },
  {
    id: 'builtin-openlibrary',
    name: 'Open Library Catalog (OPDS)',
    url: 'https://openlibrary.org/opds',
    description: 'Open Library public-domain OPDS 1.2 Atom catalog.',
    kind: 'opds',
    isBuiltIn: true,
    createdAt: 0,
  },
  {
    id: 'builtin-standardebooks',
    name: 'Standard Ebooks (OPDS)',
    url: 'https://standardebooks.org/feeds/opds',
    description: 'Carefully formatted, DRM-free public-domain EPUB editions.',
    kind: 'opds',
    isBuiltIn: true,
    createdAt: 0,
  },
]

export class OpdsFetchError extends Error {
  readonly isCorsOrNetwork: boolean
  readonly statusCode?: number

  constructor(
    message: string,
    options: { isCorsOrNetwork: boolean; statusCode?: number },
  ) {
    super(message)
    this.name = 'OpdsFetchError'
    this.isCorsOrNetwork = options.isCorsOrNetwork
    this.statusCode = options.statusCode
  }
}

export function buildCatalogSearchUrl(
  feed: OpdsFeedPage | null,
  catalog: OpdsCatalogRecord,
  query: string,
): string | null {
  const trimmed = query.trim()
  if (!trimmed) return null

  if (catalog.kind === 'gutendex') {
    const url = new URL(validateCatalogUrl(catalog.url))
    url.searchParams.set('search', trimmed)
    return url.toString()
  }

  const template = feed?.searchTemplate
  if (!template) return null
  if (
    template.includes('{searchTerms}') ||
    template.includes('%7BsearchTerms%7D')
  ) {
    const encoded = encodeURIComponent(trimmed)
    const candidate = template
      .replace('{searchTerms}', encoded)
      .replace('%7BsearchTerms%7D', encoded)
    try {
      return validateCatalogUrl(candidate)
    } catch {
      return null
    }
  }
  return null
}

/**
 * Fetches an OPDS 1.2/2.0 or Gutendex feed explicitly on user action with
 * credentials omitted. Distinguishes CORS/network failures from HTTP errors.
 */
export async function fetchOpdsFeed(
  rawUrl: string,
  kind: OpdsCatalogKind,
  signal?: AbortSignal,
): Promise<OpdsFeedPage> {
  const safeUrl = validateCatalogUrl(rawUrl)
  let response: Response
  try {
    response = await fetch(safeUrl, {
      credentials: 'omit',
      signal,
    })
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    throw new OpdsFetchError(
      'Unable to reach this catalog from the browser. The remote server may block cross-origin (CORS) requests or you may be offline.',
      { isCorsOrNetwork: true },
    )
  }

  if (!response.ok) {
    throw new OpdsFetchError(
      `Catalog returned HTTP ${response.status} (${response.statusText || 'error'}).`,
      { isCorsOrNetwork: false, statusCode: response.status },
    )
  }

  const contentType = response.headers.get('content-type') ?? ''
  const text = await response.text()
  return parseCatalogResponse(text, contentType, response.url || safeUrl, kind)
}

function extensionForBook(mimeType: string, url: string): string {
  const normalized = mimeType.split(';')[0].trim().toLowerCase()
  switch (normalized) {
    case 'application/epub+zip':
      return '.epub'
    case 'application/pdf':
      return '.pdf'
    case 'application/x-mobipocket-ebook':
      return '.mobi'
    case 'application/vnd.amazon.ebook':
      return '.azw3'
    case 'application/x-fictionbook+xml':
      return '.fb2'
    case 'application/vnd.comicbook+zip':
    case 'application/x-cbz':
      return '.cbz'
    default: {
      const clean = url.split('?')[0].split('#')[0].toLowerCase()
      if (clean.endsWith('.pdf')) return '.pdf'
      if (clean.endsWith('.mobi')) return '.mobi'
      if (clean.endsWith('.azw3')) return '.azw3'
      if (clean.endsWith('.fb2')) return '.fb2'
      if (clean.endsWith('.cbz')) return '.cbz'
      return '.epub'
    }
  }
}

function safeDownloadFileName(title: string, ext: string): string {
  const cleaned = sanitizeText(title)
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  const base = cleaned || 'catalog-book'
  return base.toLowerCase().endsWith(ext) ? base : `${base}${ext}`
}

/**
 * Downloads an acquisition link into a local File so it can flow through
 * Sanctum's Zero-Trust importBookFiles pipeline (SHA-256, DRM check, DOMPurify, OPFS).
 */
export async function downloadOpdsBook(
  acquisitionUrl: string,
  suggestedTitle: string,
  mimeType: string,
  signal?: AbortSignal,
): Promise<File> {
  const safeUrl = validateCatalogUrl(acquisitionUrl)
  let response: Response
  try {
    response = await fetch(safeUrl, {
      credentials: 'omit',
      signal,
    })
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    throw new OpdsFetchError(
      'Browser could not download this book directly (CORS blocked or network offline).',
      { isCorsOrNetwork: true },
    )
  }

  if (!response.ok) {
    throw new OpdsFetchError(
      `Download failed with HTTP ${response.status}.`,
      { isCorsOrNetwork: false, statusCode: response.status },
    )
  }

  const contentLengthHeader = response.headers.get('content-length')
  if (contentLengthHeader) {
    const expectedBytes = Number.parseInt(contentLengthHeader, 10)
    if (Number.isFinite(expectedBytes) && expectedBytes > MAX_DOWNLOAD_BYTES) {
      throw new Error('Book exceeds the 250 MB maximum download size.')
    }
  }

  const buffer = await response.arrayBuffer()
  if (buffer.byteLength === 0) {
    throw new Error('Downloaded file was empty.')
  }
  if (buffer.byteLength > MAX_DOWNLOAD_BYTES) {
    throw new Error('Book exceeds the 250 MB maximum download size.')
  }

  const resolvedMime =
    mimeType || response.headers.get('content-type') || 'application/epub+zip'
  const ext = extensionForBook(resolvedMime, response.url || safeUrl)
  const fileName = safeDownloadFileName(suggestedTitle, ext)
  return new File([buffer], fileName, {
    type: resolvedMime.split(';')[0].trim() || 'application/octet-stream',
  })
}

/**
 * Fetches an entry cover thumbnail via fetch() with credentials omitted and
 * returns a revocable blob: object URL so external https:// URLs are never
 * placed in <img src> (keeping CSP img-src strictly 'self' blob: data:).
 */
export async function fetchSafeThumbnailObjectUrl(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<string | null> {
  let safeUrl: string
  try {
    safeUrl = validateCatalogUrl(rawUrl)
  } catch {
    return null
  }

  try {
    const response = await fetch(safeUrl, {
      credentials: 'omit',
      signal,
    })
    if (!response.ok) return null
    const blob = await response.blob()
    if (
      !blob.type.toLowerCase().startsWith('image/') ||
      blob.size === 0 ||
      blob.size > MAX_THUMBNAIL_BYTES
    ) {
      return null
    }
    return URL.createObjectURL(blob)
  } catch {
    return null
  }
}
