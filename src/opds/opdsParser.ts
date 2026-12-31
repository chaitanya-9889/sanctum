import { sanitizeText } from '../security/sanitizer'
import type {
  OpdsAcquisitionLink,
  OpdsCatalogKind,
  OpdsEntry,
  OpdsFeedPage,
  OpdsNavigationLink,
} from '../types/study'

const ALLOWED_LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

const ACQUISITION_MIME_LABELS: Readonly<Record<string, string>> = {
  'application/epub+zip': 'EPUB',
  'application/pdf': 'PDF',
  'application/x-mobipocket-ebook': 'MOBI',
  'application/vnd.amazon.ebook': 'AZW3',
  'application/x-fictionbook+xml': 'FB2',
  'application/vnd.comicbook+zip': 'CBZ',
  'application/x-cbz': 'CBZ',
}

/**
 * Validates that a catalog or resource URL uses HTTPS, or HTTP solely for
 * loopback addresses (self-hosted Calibre/Kavita). Rejects javascript:, data:,
 * file:, and insecure remote http:// URLs.
 */
export function validateCatalogUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    throw new Error('Catalog URL cannot be empty.')
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Enter a valid URL starting with https:// (or http://localhost).')
  }

  if (parsed.protocol === 'https:') {
    return parsed.toString()
  }

  if (
    parsed.protocol === 'http:' &&
    ALLOWED_LOCAL_HOSTNAMES.has(parsed.hostname.toLowerCase())
  ) {
    return parsed.toString()
  }

  throw new Error(
    'Only https:// URLs or local http://localhost addresses are allowed.',
  )
}

function resolveSafeUrl(href: string | null | undefined, baseUrl: string): string | undefined {
  if (!href) return undefined
  const trimmed = href.trim()
  if (!trimmed) return undefined
  const lower = trimmed.toLowerCase()
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return undefined
  }
  try {
    const resolved = new URL(trimmed, baseUrl).toString()
    return validateCatalogUrl(resolved)
  } catch {
    return undefined
  }
}

function normalizeMime(rawType: string | null | undefined): string {
  if (!rawType) return ''
  return rawType.split(';')[0].trim().toLowerCase()
}

function getFormatLabel(mimeType: string, href: string): string | null {
  const normalized = normalizeMime(mimeType)
  if (normalized in ACQUISITION_MIME_LABELS) {
    return ACQUISITION_MIME_LABELS[normalized]
  }
  const cleanHref = href.split('?')[0].split('#')[0].toLowerCase()
  if (cleanHref.endsWith('.epub') || cleanHref.includes('.epub.')) return 'EPUB'
  if (cleanHref.endsWith('.pdf')) return 'PDF'
  if (cleanHref.endsWith('.mobi')) return 'MOBI'
  if (cleanHref.endsWith('.azw3')) return 'AZW3'
  if (cleanHref.endsWith('.fb2')) return 'FB2'
  if (cleanHref.endsWith('.cbz')) return 'CBZ'
  return null
}

function cleanText(raw: string | null | undefined): string {
  if (!raw) return ''
  return sanitizeText(raw).replace(/\s+/g, ' ').trim()
}

function directChildrenByLocalName(parent: Element, localName: string): Element[] {
  const out: Element[] = []
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i]
    if (child.localName.toLowerCase() === localName.toLowerCase()) {
      out.push(child)
    }
  }
  return out
}

function firstDirectChildText(parent: Element, localName: string): string {
  const child = directChildrenByLocalName(parent, localName)[0]
  return child ? cleanText(child.textContent) : ''
}

function isAcquisitionRel(rel: string): boolean {
  const tokens = rel.toLowerCase().split(/\s+/).filter(Boolean)
  return tokens.some(
    (token) =>
      token === 'http://opds-spec.org/acquisition' ||
      token.startsWith('http://opds-spec.org/acquisition/'),
  )
}

function hasRel(rel: string, expected: string): boolean {
  return rel
    .toLowerCase()
    .split(/\s+/)
    .includes(expected.toLowerCase())
}

function parseOpds1AcquisitionLinks(
  links: Element[],
  baseUrl: string,
): {
  acquisitionLinks: OpdsAcquisitionLink[]
  coverUrl?: string
  thumbnailUrl?: string
  navigationHref?: string
} {
  const acquisitionLinks: OpdsAcquisitionLink[] = []
  let coverUrl: string | undefined
  let thumbnailUrl: string | undefined
  let navigationHref: string | undefined

  for (const link of links) {
    const rel = link.getAttribute('rel') ?? ''
    const type = normalizeMime(link.getAttribute('type'))
    const href = resolveSafeUrl(link.getAttribute('href'), baseUrl)
    if (!href) continue

    if (hasRel(rel, 'http://opds-spec.org/image')) {
      coverUrl ??= href
      continue
    }
    if (hasRel(rel, 'http://opds-spec.org/image/thumbnail')) {
      thumbnailUrl ??= href
      continue
    }

    const formatLabel = getFormatLabel(type, href)
    if (
      (isAcquisitionRel(rel) && !rel.toLowerCase().includes('/buy')) ||
      (formatLabel && !rel.toLowerCase().includes('alternate'))
    ) {
      if (formatLabel) {
        acquisitionLinks.push({
          href,
          type: type || 'application/octet-stream',
          formatLabel,
          rel: rel ? cleanText(rel) : undefined,
          title: cleanText(link.getAttribute('title')) || undefined,
        })
      }
      continue
    }

    if (type.includes('atom+xml') && !hasRel(rel, 'self')) {
      navigationHref ??= href
    }
  }

  return { acquisitionLinks, coverUrl, thumbnailUrl, navigationHref }
}

/**
 * Parses an OPDS 1.2 Atom XML feed strictly with DOMParser and sanitizes all
 * text fields through DOMPurify (sanitizeText).
 */
export function parseOpds1Xml(xmlText: string, baseUrl: string): OpdsFeedPage {
  const safeBaseUrl = validateCatalogUrl(baseUrl)
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml')
  const parserError = doc.getElementsByTagName('parsererror')[0]
  if (parserError) {
    throw new Error('Invalid OPDS XML feed: could not parse document.')
  }

  const root = doc.documentElement
  const title = firstDirectChildText(root, 'title') || 'OPDS Catalog'
  const totalText = firstDirectChildText(root, 'totalResults')
  const totalResults =
    totalText && /^\d+$/.test(totalText) ? Number.parseInt(totalText, 10) : undefined

  const feedLinks = directChildrenByLocalName(root, 'link')
  let nextUrl: string | undefined
  let prevUrl: string | undefined
  let searchTemplate: string | undefined

  for (const link of feedLinks) {
    const rel = link.getAttribute('rel') ?? ''
    const type = normalizeMime(link.getAttribute('type'))
    const rawHref = link.getAttribute('href')
    const href = resolveSafeUrl(rawHref, safeBaseUrl)
    if (!href) continue

    if (hasRel(rel, 'next')) nextUrl ??= href
    if (hasRel(rel, 'previous') || hasRel(rel, 'prev')) prevUrl ??= href
    if (hasRel(rel, 'search') && rawHref) {
      if (type === 'application/atom+xml' || rawHref.includes('{searchTerms}')) {
        searchTemplate ??= href
      }
    }
  }

  const navigation: OpdsNavigationLink[] = []
  const entries: OpdsEntry[] = []

  const entryEls = directChildrenByLocalName(root, 'entry')
  for (let i = 0; i < entryEls.length; i += 1) {
    const el = entryEls[i]
    const entryTitle = firstDirectChildText(el, 'title') || 'Untitled'
    const entryId = firstDirectChildText(el, 'id') || `${safeBaseUrl}#entry-${i}`
    const updated = firstDirectChildText(el, 'updated') || undefined
    const language = firstDirectChildText(el, 'language') || undefined
    const summaryRaw =
      firstDirectChildText(el, 'summary') || firstDirectChildText(el, 'content')

    const authors = directChildrenByLocalName(el, 'author')
      .map((authorEl) => firstDirectChildText(authorEl, 'name'))
      .filter(Boolean)

    const categories = directChildrenByLocalName(el, 'category')
      .map((cat) =>
        cleanText(cat.getAttribute('label') || cat.getAttribute('term')),
      )
      .filter(Boolean)

    const linkEls = directChildrenByLocalName(el, 'link')
    const parsedLinks = parseOpds1AcquisitionLinks(linkEls, safeBaseUrl)

    if (parsedLinks.acquisitionLinks.length > 0) {
      entries.push({
        id: entryId,
        title: entryTitle,
        authors: authors.length > 0 ? authors : ['Unknown Author'],
        summary: summaryRaw,
        language,
        updated,
        categories,
        acquisitionLinks: parsedLinks.acquisitionLinks,
        coverUrl: parsedLinks.coverUrl,
        thumbnailUrl: parsedLinks.thumbnailUrl ?? parsedLinks.coverUrl,
      })
    } else if (parsedLinks.navigationHref) {
      navigation.push({
        title: entryTitle,
        href: parsedLinks.navigationHref,
        type: 'application/atom+xml',
        rel: 'subsection',
      })
    }
  }

  return {
    title,
    url: safeBaseUrl,
    kind: 'opds',
    navigation,
    entries,
    nextUrl,
    prevUrl,
    searchTemplate,
    totalResults,
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function extractLocalizedString(value: unknown): string {
  if (typeof value === 'string') return cleanText(value)
  const record = asRecord(value)
  if (record) {
    const first = Object.values(record).find((item) => typeof item === 'string')
    if (typeof first === 'string') return cleanText(first)
  }
  return ''
}

function extractOpds2Authors(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : raw ? [raw] : []
  const names: string[] = []
  for (const item of list) {
    if (typeof item === 'string') {
      const cleaned = cleanText(item)
      if (cleaned) names.push(cleaned)
    } else {
      const rec = asRecord(item)
      if (rec) {
        const name = extractLocalizedString(rec.name)
        if (name) names.push(name)
      }
    }
  }
  return names.length > 0 ? names : ['Unknown Author']
}

function parseOpds2Publication(raw: unknown, baseUrl: string, fallbackId: string): OpdsEntry | null {
  const pub = asRecord(raw)
  if (!pub) return null
  const metadata = asRecord(pub.metadata) ?? {}
  const title = extractLocalizedString(metadata.title) || 'Untitled'
  const id =
    (typeof pub.id === 'string' && cleanText(pub.id)) ||
    (typeof metadata.identifier === 'string' && cleanText(metadata.identifier)) ||
    fallbackId

  const authors = extractOpds2Authors(metadata.author)
  const summary =
    extractLocalizedString(metadata.description) ||
    extractLocalizedString(metadata.subtitle)
  const language = Array.isArray(metadata.language)
    ? extractLocalizedString(metadata.language[0])
    : extractLocalizedString(metadata.language)
  const updated =
    typeof metadata.modified === 'string' ? cleanText(metadata.modified) : undefined

  const categories: string[] = []
  if (Array.isArray(metadata.subject)) {
    for (const subj of metadata.subject) {
      if (typeof subj === 'string') {
        const cleaned = cleanText(subj)
        if (cleaned) categories.push(cleaned)
      } else {
        const rec = asRecord(subj)
        if (rec) {
          const name = extractLocalizedString(rec.name)
          if (name) categories.push(name)
        }
      }
    }
  }

  const acquisitionLinks: OpdsAcquisitionLink[] = []
  if (Array.isArray(pub.links)) {
    for (const rawLink of pub.links) {
      const link = asRecord(rawLink)
      if (!link || typeof link.href !== 'string') continue
      const href = resolveSafeUrl(link.href, baseUrl)
      if (!href) continue
      const relStr = Array.isArray(link.rel)
        ? link.rel.filter((r): r is string => typeof r === 'string').join(' ')
        : typeof link.rel === 'string'
          ? link.rel
          : ''
      if (relStr.toLowerCase().includes('/buy')) continue
      const type = normalizeMime(typeof link.type === 'string' ? link.type : '')
      const formatLabel = getFormatLabel(type, href)
      if (!formatLabel) continue
      if (
        isAcquisitionRel(relStr) ||
        relStr.toLowerCase().includes('acquisition') ||
        !relStr
      ) {
        acquisitionLinks.push({
          href,
          type: type || 'application/octet-stream',
          formatLabel,
          rel: relStr ? cleanText(relStr) : undefined,
          title: typeof link.title === 'string' ? cleanText(link.title) : undefined,
        })
      }
    }
  }

  if (acquisitionLinks.length === 0) return null

  let coverUrl: string | undefined
  if (Array.isArray(pub.images)) {
    for (const rawImg of pub.images) {
      const img = asRecord(rawImg)
      if (!img || typeof img.href !== 'string') continue
      const resolved = resolveSafeUrl(img.href, baseUrl)
      if (resolved) {
        coverUrl = resolved
        break
      }
    }
  }

  return {
    id,
    title,
    authors,
    summary,
    language: language || undefined,
    updated,
    categories,
    acquisitionLinks,
    coverUrl,
    thumbnailUrl: coverUrl,
  }
}

/**
 * Parses an OPDS 2.0 JSON feed and sanitizes all metadata strings.
 */
export function parseOpds2Json(json: unknown, baseUrl: string): OpdsFeedPage {
  const safeBaseUrl = validateCatalogUrl(baseUrl)
  const root = asRecord(json)
  if (!root) {
    throw new Error('Invalid OPDS 2.0 JSON feed: expected an object.')
  }

  const metadata = asRecord(root.metadata) ?? {}
  const title = extractLocalizedString(metadata.title) || 'OPDS 2.0 Catalog'
  const totalResults =
    typeof metadata.numberOfItems === 'number' &&
    Number.isFinite(metadata.numberOfItems)
      ? metadata.numberOfItems
      : undefined

  let nextUrl: string | undefined
  let prevUrl: string | undefined
  let searchTemplate: string | undefined

  if (Array.isArray(root.links)) {
    for (const rawLink of root.links) {
      const link = asRecord(rawLink)
      if (!link || typeof link.href !== 'string') continue
      const relStr = Array.isArray(link.rel)
        ? link.rel.filter((r): r is string => typeof r === 'string').join(' ')
        : typeof link.rel === 'string'
          ? link.rel
          : ''
      const href = resolveSafeUrl(link.href, safeBaseUrl)
      if (!href) continue
      if (hasRel(relStr, 'next')) nextUrl ??= href
      if (hasRel(relStr, 'previous') || hasRel(relStr, 'prev')) prevUrl ??= href
      if (hasRel(relStr, 'search')) searchTemplate ??= href
    }
  }

  const navigation: OpdsNavigationLink[] = []
  if (Array.isArray(root.navigation)) {
    for (const rawNav of root.navigation) {
      const nav = asRecord(rawNav)
      if (!nav || typeof nav.href !== 'string') continue
      const href = resolveSafeUrl(nav.href, safeBaseUrl)
      if (!href) continue
      navigation.push({
        title: extractLocalizedString(nav.title) || 'Collection',
        href,
        type: typeof nav.type === 'string' ? normalizeMime(nav.type) : undefined,
      })
    }
  }

  const entries: OpdsEntry[] = []
  if (Array.isArray(root.publications)) {
    for (let i = 0; i < root.publications.length; i += 1) {
      const entry = parseOpds2Publication(
        root.publications[i],
        safeBaseUrl,
        `${safeBaseUrl}#pub-${i}`,
      )
      if (entry) entries.push(entry)
    }
  }

  if (Array.isArray(root.groups)) {
    for (let g = 0; g < root.groups.length; g += 1) {
      const group = asRecord(root.groups[g])
      if (!group) continue
      if (Array.isArray(group.navigation)) {
        for (const rawNav of group.navigation) {
          const nav = asRecord(rawNav)
          if (!nav || typeof nav.href !== 'string') continue
          const href = resolveSafeUrl(nav.href, safeBaseUrl)
          if (!href) continue
          navigation.push({
            title: extractLocalizedString(nav.title) || 'Collection',
            href,
            type: typeof nav.type === 'string' ? normalizeMime(nav.type) : undefined,
          })
        }
      }
      if (Array.isArray(group.publications)) {
        for (let i = 0; i < group.publications.length; i += 1) {
          const entry = parseOpds2Publication(
            group.publications[i],
            safeBaseUrl,
            `${safeBaseUrl}#g${g}-pub-${i}`,
          )
          if (entry) entries.push(entry)
        }
      }
    }
  }

  return {
    title,
    url: safeBaseUrl,
    kind: 'opds',
    navigation,
    entries,
    nextUrl,
    prevUrl,
    searchTemplate,
    totalResults,
  }
}

/**
 * Parses a CORS-friendly Gutendex JSON response (Project Gutenberg catalog).
 */
export function parseGutendexJson(json: unknown, baseUrl: string): OpdsFeedPage {
  const safeBaseUrl = validateCatalogUrl(baseUrl)
  const root = asRecord(json)
  if (!root || !Array.isArray(root.results)) {
    throw new Error('Invalid Gutendex response: expected a results array.')
  }

  const totalResults =
    typeof root.count === 'number' && Number.isFinite(root.count)
      ? root.count
      : undefined
  const nextUrl =
    typeof root.next === 'string' ? resolveSafeUrl(root.next, safeBaseUrl) : undefined
  const prevUrl =
    typeof root.previous === 'string'
      ? resolveSafeUrl(root.previous, safeBaseUrl)
      : undefined

  const entries: OpdsEntry[] = []
  for (const rawBook of root.results) {
    const book = asRecord(rawBook)
    if (!book) continue
    const title = typeof book.title === 'string' ? cleanText(book.title) : 'Untitled'
    const id =
      typeof book.id === 'number' || typeof book.id === 'string'
        ? `gutendex-${String(book.id)}`
        : `${safeBaseUrl}#${title}`

    const authors = Array.isArray(book.authors)
      ? book.authors
          .map((a) => {
            const rec = asRecord(a)
            return rec && typeof rec.name === 'string' ? cleanText(rec.name) : ''
          })
          .filter(Boolean)
      : []

    const formats = asRecord(book.formats) ?? {}
    const acquisitionLinks: OpdsAcquisitionLink[] = []
    const epubUrl = resolveSafeUrl(
      typeof formats['application/epub+zip'] === 'string'
        ? formats['application/epub+zip']
        : undefined,
      safeBaseUrl,
    )
    if (epubUrl) {
      acquisitionLinks.push({
        href: epubUrl,
        type: 'application/epub+zip',
        formatLabel: 'EPUB',
      })
    }

    const mobiUrl = resolveSafeUrl(
      typeof formats['application/x-mobipocket-ebook'] === 'string'
        ? formats['application/x-mobipocket-ebook']
        : undefined,
      safeBaseUrl,
    )
    if (mobiUrl) {
      acquisitionLinks.push({
        href: mobiUrl,
        type: 'application/x-mobipocket-ebook',
        formatLabel: 'MOBI',
      })
    }

    const pdfUrl = resolveSafeUrl(
      typeof formats['application/pdf'] === 'string'
        ? formats['application/pdf']
        : undefined,
      safeBaseUrl,
    )
    if (pdfUrl) {
      acquisitionLinks.push({
        href: pdfUrl,
        type: 'application/pdf',
        formatLabel: 'PDF',
      })
    }

    if (acquisitionLinks.length === 0) continue

    const coverUrl = resolveSafeUrl(
      typeof formats['image/jpeg'] === 'string'
        ? formats['image/jpeg']
        : typeof formats['image/png'] === 'string'
          ? formats['image/png']
          : undefined,
      safeBaseUrl,
    )

    const summaries = Array.isArray(book.summaries)
      ? book.summaries
          .filter((s): s is string => typeof s === 'string')
          .map((s) => cleanText(s))
          .filter(Boolean)
      : []

    const subjects = Array.isArray(book.subjects)
      ? book.subjects
          .filter((s): s is string => typeof s === 'string')
          .map((s) => cleanText(s))
          .filter(Boolean)
      : []

    const bookshelves = Array.isArray(book.bookshelves)
      ? book.bookshelves
          .filter((s): s is string => typeof s === 'string')
          .map((s) => cleanText(s))
          .filter(Boolean)
      : []

    const languages = Array.isArray(book.languages)
      ? book.languages.filter((l): l is string => typeof l === 'string')
      : []

    entries.push({
      id,
      title,
      authors: authors.length > 0 ? authors : ['Unknown Author'],
      summary: summaries[0] ?? bookshelves.slice(0, 2).join(' · '),
      language: languages[0] ? cleanText(languages[0]) : undefined,
      categories: [...bookshelves.slice(0, 2), ...subjects.slice(0, 3)],
      acquisitionLinks,
      coverUrl,
      thumbnailUrl: coverUrl,
    })
  }

  return {
    title: 'Project Gutenberg (Gutendex)',
    url: safeBaseUrl,
    kind: 'gutendex',
    navigation: [],
    entries,
    nextUrl,
    prevUrl,
    searchTemplate: 'https://gutendex.com/books/?search={searchTerms}',
    totalResults,
  }
}

/**
 * Parses an OPDS 1.2 Atom XML, OPDS 2.0 JSON, or Gutendex JSON response.
 */
export function parseCatalogResponse(
  text: string,
  contentType: string,
  baseUrl: string,
  kind: OpdsCatalogKind,
): OpdsFeedPage {
  const trimmed = text.trim()
  const lowerType = contentType.toLowerCase()
  const looksJson =
    kind === 'gutendex' ||
    lowerType.includes('json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[')

  if (looksJson) {
    const parsed: unknown = JSON.parse(trimmed)
    if (
      kind === 'gutendex' ||
      (asRecord(parsed) && Array.isArray(asRecord(parsed)?.results))
    ) {
      return parseGutendexJson(parsed, baseUrl)
    }
    return parseOpds2Json(parsed, baseUrl)
  }

  return parseOpds1Xml(trimmed, baseUrl)
}
