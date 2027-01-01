import type { BookFormat, BookRecord, BookStatus, ReadingProgress } from '../types/book'

const AUTHOR_SUFFIX_RE =
  /^(?:jr\.?|sr\.?|ii|iii|iv|v|phd|ph\.d\.?|md|m\.d\.?|esq\.?|dds|d\.d\.s\.?|obe|cbe|mbe)$/i

function normalizeSingleAuthor(segment: string): string {
  const cleaned = segment.replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  if (!cleaned.includes(',')) return cleaned

  const parts = cleaned
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)

  if (parts.length === 2) {
    const [left, right] = parts
    // Preserve trailing suffixes like "Martin Luther King, Jr."
    if (AUTHOR_SUFFIX_RE.test(right)) {
      return `${left}, ${right}`
    }
    // Avoid flipping comma-separated co-authors like "John Smith, Jane Doe"
    const leftWords = left.split(/\s+/).length
    const rightWords = right.split(/\s+/).length
    if (leftWords >= 2 && rightWords >= 2) {
      return cleaned
    }
    return `${right} ${left}`.replace(/\s+/g, ' ').trim()
  }

  if (parts.length === 3 && AUTHOR_SUFFIX_RE.test(parts[2])) {
    // Handle "King, Stephen, Jr." -> "Stephen King, Jr."
    return `${parts[1]} ${parts[0]}, ${parts[2]}`.replace(/\s+/g, ' ').trim()
  }

  return cleaned
}

/**
 * Normalizes author names from inverted "Last, First" format into "First Last"
 * while preserving suffixes (Jr., Sr., III, PhD) and multi-author lists
 * separated by ";" or " & ".
 */
export function normalizeAuthorName(raw: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim()
  if (!trimmed) return ''

  if (trimmed.includes(';')) {
    return trimmed
      .split(';')
      .map(normalizeSingleAuthor)
      .filter(Boolean)
      .join('; ')
  }

  if (trimmed.includes(' & ')) {
    return trimmed
      .split(' & ')
      .map(normalizeSingleAuthor)
      .filter(Boolean)
      .join(' & ')
  }

  return normalizeSingleAuthor(trimmed)
}

export interface SplitTitleResult {
  title: string
  subtitle: string | null
}

/**
 * Splits long colon-delimited titles (e.g. "The Housemaid: An absolutely...")
 * into a clean main title and optional subtitle when the prefix is meaningful
 * (>= 3 characters) and the colon is not part of a numeric ratio or time.
 */
export function splitTitleSubtitle(raw: string): SplitTitleResult {
  const trimmed = raw.replace(/\s+/g, ' ').trim()
  if (!trimmed) return { title: 'Untitled Book', subtitle: null }

  const colonIdx = trimmed.indexOf(':')
  if (colonIdx === -1) return { title: trimmed, subtitle: null }

  const prevChar = trimmed[colonIdx - 1] ?? ''
  const nextChar = trimmed[colonIdx + 1] ?? ''
  if (/\d/.test(prevChar) && /\d/.test(nextChar)) {
    return { title: trimmed, subtitle: null }
  }

  const mainTitle = trimmed.slice(0, colonIdx).trim()
  const subtitle = trimmed.slice(colonIdx + 1).trim()
  if (mainTitle.length < 3 || !subtitle) {
    return { title: trimmed, subtitle: null }
  }

  return { title: mainTitle, subtitle }
}

/**
 * Determines whether progress warrants auto-promoting a book's status to
 * 'reading'. Never overwrites explicit 'paused', 'finished', or 'reading'.
 */
export function shouldAutoPromoteToReading(
  currentStatus: BookStatus | undefined,
  format: BookFormat,
  progress: Pick<ReadingProgress, 'fraction' | 'page'> | undefined,
): boolean {
  if (!progress) return false
  if (currentStatus && currentStatus !== 'want_to_read') return false
  if (format === 'pdf') {
    return (progress.page ?? 0) > 1
  }
  return progress.fraction > 0
}

/**
 * Resolves the next status when progress changes, promoting only
 * 'want_to_read' (or unset) books to 'reading'.
 */
export function resolveAutoReadingStatus(
  currentStatus: BookStatus | undefined,
  format: BookFormat,
  progress: Pick<ReadingProgress, 'fraction' | 'page'> | undefined,
): BookStatus {
  if (shouldAutoPromoteToReading(currentStatus, format, progress)) {
    return 'reading'
  }
  return currentStatus ?? 'want_to_read'
}

const SUPPORTED_EXT_RE = /\.(?:epub|pdf|mobi|azw3|fb2|cbz)$/i

const MINOR_TITLE_WORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'by',
  'for',
  'from',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
])

function isSlugLikeCase(value: string): boolean {
  return value === value.toLowerCase() || value === value.toUpperCase()
}

function capitalizeWord(word: string): string {
  if (!word) return word
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
}

function smartTitleCase(raw: string, keepMinorWordsLower: boolean): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  if (!isSlugLikeCase(cleaned)) return cleaned

  const words = cleaned.split(' ')
  return words
    .map((word, index) => {
      const lower = word.toLowerCase()
      const isEdge = index === 0 || index === words.length - 1
      if (keepMinorWordsLower && !isEdge && MINOR_TITLE_WORDS.has(lower)) {
        return lower
      }
      return capitalizeWord(word)
    })
    .join(' ')
}

export interface ParsedFilenameMetadata {
  title: string
  author?: string
}

/**
 * Extracts a clean display title and optional author from book filenames such as
 * "the-psychology-of-money-by-morgan-housel.epub" or "atomic_habits_by_james_clear.pdf".
 * Uses the last " by " separator when both sides are non-empty, applies smart
 * title-casing only to slug-like (all-lower / all-upper) strings, and preserves
 * intentional mixed casing.
 */
export function parseFilenameMetadata(
  filename: string,
): ParsedFilenameMetadata {
  const withoutExt = filename.replace(SUPPORTED_EXT_RE, '').trim()
  const spaced = withoutExt.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!spaced) return { title: 'Untitled Book' }

  const matches = Array.from(spaced.matchAll(/\s+by\s+/gi))
  let rawTitle = spaced
  let rawAuthor: string | undefined

  if (matches.length > 0) {
    const last = matches[matches.length - 1]
    const splitStart = last.index ?? -1
    const splitEnd = splitStart + last[0].length
    const candidateTitle = splitStart > 0 ? spaced.slice(0, splitStart).trim() : ''
    const candidateAuthor = spaced.slice(splitEnd).trim()
    if (candidateTitle && candidateAuthor) {
      rawTitle = candidateTitle
      rawAuthor = candidateAuthor
    }
  }

  const title = smartTitleCase(rawTitle, true) || 'Untitled Book'
  const author = rawAuthor
    ? normalizeAuthorName(smartTitleCase(rawAuthor, false)) || undefined
    : undefined

  return author ? { title, author } : { title }
}

const LEADING_ARTICLES = new Set(['a', 'an', 'the'])
const INITIALS_SKIP_WORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'and',
  'or',
  'in',
  'on',
  'at',
  'to',
  'for',
  'by',
  'with',
])

/**
 * Derives a compact 1–2 character uppercase monogram from a book's main title,
 * skipping leading articles (a/an/the) when additional words exist and favoring
 * significant words for the second initial.
 */
export function getBookInitials(title: string): string {
  const tokens = title.match(/[\p{L}\p{N}]+/gu) ?? []
  const rawFirst = tokens[0]
  if (!rawFirst) return ''

  const withoutLeading =
    tokens.length > 1 && LEADING_ARTICLES.has(rawFirst.toLowerCase())
      ? tokens.slice(1)
      : tokens

  const first = withoutLeading[0]
  if (!first) return ''
  if (withoutLeading.length === 1) {
    return Array.from(first)[0]?.toUpperCase() ?? ''
  }

  const second =
    withoutLeading
      .slice(1)
      .find((word) => !INITIALS_SKIP_WORDS.has(word.toLowerCase())) ??
    withoutLeading[1]

  const firstChar = Array.from(first)[0]?.toUpperCase() ?? ''
  const secondChar = second ? (Array.from(second)[0]?.toUpperCase() ?? '') : ''
  return `${firstChar}${secondChar}`
}

export function getBookMetadataBackfillPatch(
  book: BookRecord,
  progress: ReadingProgress | undefined,
): { status?: BookStatus; author?: string } | null {
  const patch: { status?: BookStatus; author?: string } = {}
  if (shouldAutoPromoteToReading(book.status, book.format, progress)) {
    patch.status = 'reading'
  }
  const normalizedAuthor = normalizeAuthorName(book.author)
  if (normalizedAuthor && normalizedAuthor !== book.author) {
    patch.author = normalizedAuthor
  }
  return patch.status || patch.author ? patch : null
}
