import type { BookRecord } from '../types/book'

export interface SimilarBookMatch {
  book: BookRecord
  score: number
  sharedTerms: string[]
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her',
  'was', 'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man',
  'new', 'now', 'old', 'see', 'two', 'way', 'who', 'boy', 'did', 'its', 'let',
  'put', 'say', 'she', 'too', 'use', 'that', 'with', 'have', 'this', 'will',
  'your', 'from', 'they', 'know', 'want', 'been', 'good', 'much', 'some', 'time',
  'very', 'when', 'come', 'here', 'just', 'like', 'long', 'make', 'many', 'more',
  'only', 'over', 'such', 'take', 'than', 'them', 'well', 'were', 'what', 'into',
  'also', 'about', 'after', 'again', 'being', 'could', 'doing', 'during', 'each',
  'even', 'every', 'first', 'found', 'great', 'would', 'their', 'there', 'these',
  'thing', 'think', 'those', 'three', 'under', 'using', 'where', 'which', 'while',
  'without', 'years', 'other', 'through', 'because', 'between', 'before', 'still',
  'most', 'should', 'never', 'must', 'then', 'both', 'down', 'back', 'book', 'chapter',
  'edition', 'author', 'unknown', 'page', 'pages', 'part', 'introduction', 'preface',
])

const MAX_FULLTEXT_CHARS_PER_BOOK = 12_000

function normalizeTokenSuffix(token: string): string {
  if (token.length <= 4) return token
  if (token.endsWith('ies') && token.length > 5) {
    return `${token.slice(0, -3)}y`
  }
  if (token.endsWith('ing') && token.length > 6) {
    return token.slice(0, -3)
  }
  if (token.endsWith('ed') && token.length > 5) {
    return token.slice(0, -2)
  }
  if (token.endsWith('es') && token.length > 5 && !/(?:ses|xes|zes|ches|shes)$/.test(token)) {
    return token.slice(0, -1)
  }
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 4) {
    return token.slice(0, -1)
  }
  return token
}

/**
 * Lowercases, strips punctuation & numeric-only tokens, removes common English
 * stopwords, drops tokens shorter than 3 characters, and applies lightweight
 * suffix normalization (no external NLP libraries).
 */
export function tokenizeText(text: string): string[] {
  if (!text) return []
  const cleaned = text.toLowerCase().replace(/[^a-z\s]+/g, ' ')
  const rawTokens = cleaned.split(/\s+/)
  const result: string[] = []
  for (const raw of rawTokens) {
    if (raw.length < 3 || STOPWORDS.has(raw)) continue
    const stemmed = normalizeTokenSuffix(raw)
    if (stemmed.length < 3 || STOPWORDS.has(stemmed)) continue
    result.push(stemmed)
  }
  return result
}

function addWeightedTokens(
  counts: Map<string, number>,
  text: string | undefined,
  weight: number,
): void {
  if (!text) return
  for (const token of tokenizeText(text)) {
    counts.set(token, (counts.get(token) ?? 0) + weight)
  }
}

function buildBookTermCounts(
  book: BookRecord,
  shelfNamesById: Map<string, string>,
  fullTextExcerpt: string | undefined,
): { counts: Map<string, number>; authorTokens: Set<string> } {
  const counts = new Map<string, number>()

  // High weight (3x): title, author, seriesName, tags, shelves
  addWeightedTokens(counts, book.title, 3)
  addWeightedTokens(counts, book.author, 3)
  addWeightedTokens(counts, book.seriesName, 3)
  if (book.tags?.length) {
    addWeightedTokens(counts, book.tags.join(' '), 3)
  }
  if (book.shelves?.length) {
    const shelfText = book.shelves
      .map((id) => shelfNamesById.get(id) ?? id)
      .join(' ')
    addWeightedTokens(counts, shelfText, 3)
  }

  // Medium weight (2x): description
  addWeightedTokens(counts, book.description, 2)

  // Standard weight (1x): bounded full-text excerpt from searchIndex
  if (fullTextExcerpt) {
    addWeightedTokens(
      counts,
      fullTextExcerpt.slice(0, MAX_FULLTEXT_CHARS_PER_BOOK),
      1,
    )
  }

  const authorTokens = new Set(tokenizeText(book.author))
  return { counts, authorTokens }
}

/**
 * Pure local TF-IDF + Cosine Similarity book recommender with explainable sharedTerms.
 */
export function findSimilarBooks(
  targetBookId: string,
  books: BookRecord[],
  textByBookId: Map<string, string>,
  topK = 4,
  shelfNamesById: Map<string, string> = new Map(),
): SimilarBookMatch[] {
  if (books.length < 2 || topK <= 0) return []
  const targetExists = books.some((book) => book.id === targetBookId)
  if (!targetExists) return []

  const totalDocs = books.length
  const docTermCounts = new Map<string, Map<string, number>>()
  const docAuthorTokens = new Map<string, Set<string>>()
  const docFreq = new Map<string, number>()

  for (const book of books) {
    const { counts, authorTokens } = buildBookTermCounts(
      book,
      shelfNamesById,
      textByBookId.get(book.id),
    )
    docTermCounts.set(book.id, counts)
    docAuthorTokens.set(book.id, authorTokens)
    for (const term of counts.keys()) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1)
    }
  }

  const idf = new Map<string, number>()
  for (const [term, df] of docFreq.entries()) {
    idf.set(term, Math.log((totalDocs + 1) / (df + 1)) + 1)
  }

  const buildNormalizedVector = (
    counts: Map<string, number>,
  ): { vec: Map<string, number>; norm: number } => {
    const vec = new Map<string, number>()
    let sumSq = 0
    for (const [term, rawTf] of counts.entries()) {
      if (rawTf <= 0) continue
      const weight = (1 + Math.log(rawTf)) * (idf.get(term) ?? 1)
      vec.set(term, weight)
      sumSq += weight * weight
    }
    const norm = Math.sqrt(sumSq)
    if (norm > 0) {
      for (const [term, weight] of vec.entries()) {
        vec.set(term, weight / norm)
      }
    }
    return { vec, norm }
  }

  const targetCounts = docTermCounts.get(targetBookId)
  if (!targetCounts || targetCounts.size === 0) return []
  const { vec: targetVec, norm: targetNorm } = buildNormalizedVector(targetCounts)
  if (targetNorm === 0) return []
  const targetAuthorTokens = docAuthorTokens.get(targetBookId) ?? new Set<string>()

  const matches: SimilarBookMatch[] = []

  for (const candidate of books) {
    if (candidate.id === targetBookId) continue
    const candCounts = docTermCounts.get(candidate.id)
    if (!candCounts || candCounts.size === 0) continue

    const { vec: candVec, norm: candNorm } = buildNormalizedVector(candCounts)
    if (candNorm === 0) continue

    let dot = 0
    const contributions: Array<{ term: string; value: number; isAuthorOnly: boolean }> = []
    const candAuthorTokens = docAuthorTokens.get(candidate.id) ?? new Set<string>()

    for (const [term, tWeight] of targetVec.entries()) {
      const cWeight = candVec.get(term)
      if (cWeight === undefined) continue
      const contrib = tWeight * cWeight
      dot += contrib
      const isAuthorOnly =
        targetAuthorTokens.has(term) && candAuthorTokens.has(term)
      contributions.push({ term, value: contrib, isAuthorOnly })
    }

    if (dot <= 0.001) continue

    contributions.sort((a, b) => b.value - a.value)
    const contentTerms = contributions
      .filter((item) => !item.isAuthorOnly)
      .map((item) => item.term)
    const chosenTerms =
      contentTerms.length >= 2
        ? contentTerms.slice(0, 5)
        : contributions.slice(0, 5).map((item) => item.term)

    matches.push({
      book: candidate,
      score: Math.min(1, Math.max(0, dot)),
      sharedTerms: chosenTerms,
    })
  }

  matches.sort((a, b) => b.score - a.score || a.book.title.localeCompare(b.book.title))
  return matches.slice(0, topK)
}
