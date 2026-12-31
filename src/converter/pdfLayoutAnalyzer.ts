import type {
  ContentBlock,
  ConversionStats,
  EpubChapterInput,
  PdfConversionOptions,
  PdfOutlineEntry,
  RawPdfPage,
  RawTextSpan,
} from './types'

interface VisualLine {
  pageNumber: number
  column: 'single' | 'left' | 'right'
  x: number
  y: number
  width: number
  height: number
  fontSize: number
  text: string
  spans: RawTextSpan[]
}

interface PageGeometry {
  leftMarginX: number
  maxRightEdge: number
  columnWidth: number
}

interface MarginCluster {
  key: string
  pages: Set<number>
  isTiny: boolean
}

const HEADER_FOOTER_ZONE = 0.15
const MIN_PAGES_FOR_ALL_RECURRENCE = 4
const MIN_PAGES_FOR_PARITY_RECURRENCE = 6
const ALL_RECURRENCE_RATIO = 0.35
const PARITY_RECURRENCE_RATIO = 0.25
const TINY_HEADER_RECURRENCE_RATIO = 0.2

const SAFETY_CHUNK_WORD_THRESHOLD = 6000
const SAFETY_CHUNK_TARGET_WORDS = 4000

const STANDALONE_PAGE_NUMBER_RE =
  /^[-–—[\]()\s]*(?:page\s*)?(?:\d{1,4}|[ivxlcdm]{1,7})(?:\s*(?:of|\/)\s*\d{1,4})?[-–—[\]()\s]*$/i
const BLANK_PAGE_RE = /^[■▪□\s]*BLANK\s*PAGE[\s\d■▪□]*$/i
const TERMINAL_PUNCTUATION_RE = /[.!?…’'”":][”’"')\]\s]*$/
const TRAILING_HYPHEN_RE = /([A-Za-z])[-‐‑\u00AD\uFFFD]$/
const MID_WORD_ARTIFACT_RE = /([A-Za-z])[\u00AD\uFFFD]([a-z])/g
const LEADING_LOWER_RE = /^[a-z]/

const CHAPTER_NUMBER_WORDS =
  '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:[-\\s](?:one|two|three|four|five|six|seven|eight|nine))?|thirty|forty|fifty)'
const STRUCTURAL_CHAPTER_RE = new RegExp(
  `^(?:chapter|part|book|section)\\s+(?:\\d{1,4}|[ivxlcdm]{1,7}|${CHAPTER_NUMBER_WORDS})(?:\\s*[:.\\-–—]\\s*.*)?$`,
  'i',
)
const FRONT_BACK_MATTER_RE =
  /^(?:prologue|epilogue|author['’]s\s+note|preface|foreword|introduction|afterword|acknowledg(?:e)?ments|about\s+the\s+author|copyright|about\s+the\s+publisher|appendix(?:\s+(?:[A-Z]|\d+|[ivxlcdm]+))?(?:\s*[:.\-–—]\s*.*)?)(?:\s*[:.\-–—]\s*.*)?$/i
const ABOUT_PERSON_RE =
  /^about\s+[A-Z][A-Za-z.'’-]+(?:\s+[A-Z][A-Za-z.'’-]+){0,3}$/
const ROMAN_SCENE_BREAK_RE =
  /^(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|XIII|XIV|XV|XVI|XVII|XVIII|XIX|XX|XXI|XXII|XXIII|XXIV|XXV|XXVI|XXVII|XXVIII|XXIX|XXX)\.?$/

function quantizeFontSize(size: number): number {
  const safe = Number.isFinite(size) && size > 0 ? size : 11
  return Math.round(safe * 2) / 2
}

function quantizeMargin(value: number): number {
  return Math.round(value / 2) * 2
}

function normalizeSpanText(raw: string): string {
  return raw.replace(/\u00A0/g, ' ').replace(/[\u200B\uFEFF]/g, '')
}

function repairMidWordArtifacts(text: string): {
  text: string
  repaired: number
} {
  let current = text
  let repaired = 0
  let previous = ''
  while (current !== previous) {
    previous = current
    current = current.replace(MID_WORD_ARTIFACT_RE, (_, left: string, right: string) => {
      repaired += 1
      return `${left}${right}`
    })
  }
  return { text: current, repaired }
}

function normalizeMarginText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\bpage\s+\d+(?:\s+of\s+\d+)?\b/g, 'page #')
    .replace(/\b\d+\b/g, '#')
    .replace(/\b[ivxlcdm]{2,7}\b/g, '#')
    .replace(/[^a-z0-9#\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeHeadingKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/**
 * Returns true if the Levenshtein edit distance between a and b is <= maxDist.
 * Uses early-exit banded DP so fuzzy margin clustering stays fast on 300+ page books.
 */
function levenshteinWithin(a: string, b: string, maxDist: number): boolean {
  if (a === b) return true
  const lenA = a.length
  const lenB = b.length
  if (Math.abs(lenA - lenB) > maxDist) return false

  let prev = new Array<number>(lenB + 1)
  let curr = new Array<number>(lenB + 1)
  for (let j = 0; j <= lenB; j += 1) {
    prev[j] = j
  }

  for (let i = 1; i <= lenA; i += 1) {
    curr[0] = i
    let rowMin = curr[0]
    const charA = a.charCodeAt(i - 1)
    for (let j = 1; j <= lenB; j += 1) {
      const cost = charA === b.charCodeAt(j - 1) ? 0 : 1
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      curr[j] = val
      if (val < rowMin) rowMin = val
    }
    if (rowMin > maxDist) return false
    const swap = prev
    prev = curr
    curr = swap
  }

  return prev[lenB] <= maxDist
}

function marginKeysMatch(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length >= 8 && b.length >= 8) {
    return levenshteinWithin(a, b, 2)
  }
  return false
}

function addToMarginClusters(
  clusters: MarginCluster[],
  key: string,
  pageNumber: number,
  isTiny: boolean,
): void {
  for (const cluster of clusters) {
    if (cluster.isTiny === isTiny && marginKeysMatch(cluster.key, key)) {
      cluster.pages.add(pageNumber)
      return
    }
  }
  clusters.push({ key, pages: new Set([pageNumber]), isTiny })
}

function joinSpansOnLine(spans: RawTextSpan[]): {
  text: string
  repaired: number
} {
  if (spans.length === 0) return { text: '', repaired: 0 }
  const sorted = [...spans].sort((a, b) => a.x - b.x)
  let out = sorted[0].text
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1]
    const curr = sorted[i]
    if (!curr.text) continue
    const gap = curr.x - (prev.x + prev.width)
    const minFont = Math.min(prev.fontSize, curr.fontSize)
    const spaceThreshold = Math.max(0.8, minFont * 0.18)
    const needsSpace =
      gap > spaceThreshold && !out.endsWith(' ') && !curr.text.startsWith(' ')
    out += needsSpace ? ` ${curr.text}` : curr.text
  }
  const collapsed = out.replace(/\s+/g, ' ').trim()
  return repairMidWordArtifacts(collapsed)
}

function clusterSpansIntoLines(
  spans: RawTextSpan[],
  pageNumber: number,
  column: VisualLine['column'],
): { lines: VisualLine[]; repaired: number } {
  const clean: RawTextSpan[] = []
  for (const span of spans) {
    const normalized = normalizeSpanText(span.text)
    if (normalized.trim().length > 0) {
      clean.push(normalized === span.text ? span : { ...span, text: normalized })
    }
  }
  if (clean.length === 0) return { lines: [], repaired: 0 }

  // Sort strictly top-to-bottom by baseline/center (never trust raw PDF stream order).
  const spanCenterY = (s: RawTextSpan) => s.y + (s.height || s.fontSize) * 0.5
  const spanBaselineY = (s: RawTextSpan) => s.y + s.fontSize
  const sorted = [...clean].sort(
    (a, b) => spanCenterY(a) - spanCenterY(b) || a.x - b.x,
  )

  const groups: RawTextSpan[][] = []
  for (const span of sorted) {
    const lastGroup = groups[groups.length - 1]
    if (!lastGroup) {
      groups.push([span])
      continue
    }
    const refCenter =
      lastGroup.reduce((sum, s) => sum + spanCenterY(s), 0) / lastGroup.length
    const refBaseline =
      lastGroup.reduce((sum, s) => sum + spanBaselineY(s), 0) / lastGroup.length
    const refFont =
      lastGroup.reduce((sum, s) => sum + s.fontSize, 0) / lastGroup.length
    const tolerance = Math.max(3.5, Math.min(refFont, span.fontSize) * 0.45)

    if (
      Math.abs(spanCenterY(span) - refCenter) <= tolerance ||
      Math.abs(spanBaselineY(span) - refBaseline) <= tolerance
    ) {
      lastGroup.push(span)
    } else {
      groups.push([span])
    }
  }

  let repairedTotal = 0
  const lines = groups
    .map((group) => {
      const joined = joinSpansOnLine(group)
      repairedTotal += joined.repaired
      if (!joined.text) return null
      let minX = Infinity
      let maxX = -Infinity
      let minY = Infinity
      let maxH = 0
      let weightedSize = 0
      let totalWeight = 0

      for (const s of group) {
        minX = Math.min(minX, s.x)
        maxX = Math.max(maxX, s.x + s.width)
        minY = Math.min(minY, s.y)
        maxH = Math.max(maxH, s.height || s.fontSize)
        const w = Math.max(1, s.text.trim().length)
        weightedSize += quantizeFontSize(s.fontSize) * w
        totalWeight += w
      }

      return {
        pageNumber,
        column,
        x: minX,
        y: minY,
        width: Math.max(0, maxX - minX),
        height: maxH,
        fontSize: quantizeFontSize(weightedSize / Math.max(1, totalWeight)),
        text: joined.text,
        spans: group,
      } satisfies VisualLine
    })
    .filter((line): line is VisualLine => line !== null)
    .sort((a, b) => a.y - b.y || a.x - b.x)

  return { lines, repaired: repairedTotal }
}

function countSimultaneousRows(
  leftLines: VisualLine[],
  rightLines: VisualLine[],
): number {
  let rows = 0
  for (const lLine of leftLines) {
    const tol = Math.max(8, lLine.fontSize * 0.9)
    if (rightLines.some((rLine) => Math.abs(rLine.y - lLine.y) <= tol)) {
      rows += 1
    }
  }
  return rows
}

function detectAndSortMultiColumn(
  page: RawPdfPage,
  singleLines: VisualLine[],
): { lines: VisualLine[]; isMultiColumn: boolean; repaired: number } {
  const usable = page.spans.filter((s) => normalizeSpanText(s.text).trim().length > 0)
  if (usable.length < 8 || page.width <= 0) {
    return { lines: singleLines, isMultiColumn: false, repaired: 0 }
  }

  const gutterMin = page.width * 0.35
  const gutterMax = page.width * 0.65
  const step = Math.max(4, page.width * 0.02)
  const gutterHalf = Math.max(6, page.width * 0.012)
  const narrowSpans = usable.filter((s) => s.width < page.width * 0.52)

  let bestGutter: number | null = null
  let bestScore = 0

  for (let g = gutterMin; g <= gutterMax; g += step) {
    let crossings = 0
    const leftSpans: RawTextSpan[] = []
    const rightSpans: RawTextSpan[] = []

    for (const s of narrowSpans) {
      const rightEdge = s.x + s.width
      if (rightEdge <= g - gutterHalf) {
        leftSpans.push(s)
      } else if (s.x >= g + gutterHalf) {
        rightSpans.push(s)
      } else {
        crossings += 1
      }
    }

    if (leftSpans.length < 4 || rightSpans.length < 4) continue
    if (crossings > Math.max(0, Math.floor(narrowSpans.length * 0.06))) continue

    const leftRes = clusterSpansIntoLines(leftSpans, page.pageNumber, 'left')
    const rightRes = clusterSpansIntoLines(rightSpans, page.pageNumber, 'right')
    if (leftRes.lines.length < 4 || rightRes.lines.length < 4) continue

    const simultaneousRows = countSimultaneousRows(leftRes.lines, rightRes.lines)
    const nonColumnSpans = Math.max(
      0,
      usable.length - leftSpans.length - rightSpans.length,
    )
    const coverage =
      (leftRes.lines.length + rightRes.lines.length) /
      Math.max(1, leftRes.lines.length + rightRes.lines.length + nonColumnSpans)

    const strongSimultaneous = simultaneousRows >= 6
    const cleanNonOverlapping =
      crossings === 0 && simultaneousRows >= 3 && coverage >= 0.4

    if (!strongSimultaneous && !cleanNonOverlapping) continue

    const score =
      simultaneousRows * 2 +
      Math.min(leftRes.lines.length, rightRes.lines.length) -
      crossings * 4
    if (score > bestScore) {
      bestScore = score
      bestGutter = g
    }
  }

  if (bestGutter === null) {
    return { lines: singleLines, isMultiColumn: false, repaired: 0 }
  }

  const leftColSpans: RawTextSpan[] = []
  const rightColSpans: RawTextSpan[] = []
  const spanningSpans: RawTextSpan[] = []

  for (const s of usable) {
    const rightEdge = s.x + s.width
    const crossesGutter =
      s.x < bestGutter - gutterHalf && rightEdge > bestGutter + gutterHalf
    if (crossesGutter || s.width >= page.width * 0.55) {
      spanningSpans.push(s)
    } else if (s.x + s.width / 2 <= bestGutter) {
      leftColSpans.push(s)
    } else {
      rightColSpans.push(s)
    }
  }

  const leftCluster = clusterSpansIntoLines(leftColSpans, page.pageNumber, 'left')
  const rightCluster = clusterSpansIntoLines(rightColSpans, page.pageNumber, 'right')
  const spanCluster = clusterSpansIntoLines(spanningSpans, page.pageNumber, 'single')

  const colTopY = Math.min(
    leftCluster.lines[0]?.y ?? Infinity,
    rightCluster.lines[0]?.y ?? Infinity,
  )
  const colBottomY = Math.max(
    leftCluster.lines[leftCluster.lines.length - 1]?.y ?? -Infinity,
    rightCluster.lines[rightCluster.lines.length - 1]?.y ?? -Infinity,
  )

  const topSpanning = spanCluster.lines.filter((line) => line.y < colTopY - 2)
  const bottomSpanning = spanCluster.lines.filter(
    (line) => line.y > colBottomY + 2,
  )
  const middleSpanning = spanCluster.lines.filter(
    (line) => line.y >= colTopY - 2 && line.y <= colBottomY + 2,
  )

  const ordered = [
    ...topSpanning,
    ...middleSpanning.sort((a, b) => a.y - b.y),
    ...leftCluster.lines,
    ...rightCluster.lines,
    ...bottomSpanning,
  ]

  return {
    lines: ordered,
    isMultiColumn: true,
    repaired: leftCluster.repaired + rightCluster.repaired + spanCluster.repaired,
  }
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid]
}

function computePercentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)))
  return sorted[idx]
}

function computeMode(values: number[], fallback: number): number {
  if (values.length === 0) return fallback
  const counts = new Map<number, number>()
  for (const val of values) {
    counts.set(val, (counts.get(val) ?? 0) + 1)
  }
  let bestVal = fallback
  let bestCount = -1
  for (const [val, count] of counts.entries()) {
    if (count > bestCount || (count === bestCount && val < bestVal)) {
      bestCount = count
      bestVal = val
    }
  }
  return bestVal
}

function computeBodyFontSizeMode(lines: VisualLine[]): number {
  const histogram = new Map<number, number>()
  for (const line of lines) {
    const bucket = quantizeFontSize(line.fontSize)
    histogram.set(bucket, (histogram.get(bucket) ?? 0) + line.text.length)
  }

  let bestSize = 11
  let bestWeight = -1
  for (const [size, weight] of histogram.entries()) {
    if (weight > bestWeight || (weight === bestWeight && size < bestSize)) {
      bestWeight = weight
      bestSize = size
    }
  }
  return bestSize
}

function isStructuralChapterTitle(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > 80) return false
  if (/[,;]$/.test(trimmed)) return false
  return (
    STRUCTURAL_CHAPTER_RE.test(trimmed) ||
    FRONT_BACK_MATTER_RE.test(trimmed) ||
    ABOUT_PERSON_RE.test(trimmed)
  )
}

function isRomanSceneBreak(
  text: string,
  nextLine: VisualLine | undefined,
): boolean {
  const trimmed = text.trim()
  if (!ROMAN_SCENE_BREAK_RE.test(trimmed)) return false
  // Avoid mistaking the English pronoun "I" wrapped before a lowercase word for a scene break.
  if (trimmed.replace(/\.$/, '') === 'I' && nextLine) {
    if (LEADING_LOWER_RE.test(nextLine.text.trim())) {
      return false
    }
  }
  return true
}

function countWords(text: string): number {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

function splitLongChapterIntoParts(
  chapter: EpubChapterInput,
): EpubChapterInput[] {
  const blocks = chapter.blocks ?? []
  const totalWords = blocks.reduce((sum, b) => sum + countWords(b.text ?? ''), 0)
  if (totalWords <= SAFETY_CHUNK_WORD_THRESHOLD) {
    return [chapter]
  }

  const parts: EpubChapterInput[] = []
  let currentBlocks: ContentBlock[] = []
  let currentWords = 0

  const flush = () => {
    if (currentBlocks.length === 0) return
    const partNum = parts.length + 1
    parts.push({
      id: `ch-${partNum}`,
      title:
        chapter.title && chapter.title !== 'Document'
          ? `${chapter.title} (Part ${partNum})`
          : `Part ${partNum}`,
      blocks: currentBlocks,
    })
    currentBlocks = []
    currentWords = 0
  }

  for (const block of blocks) {
    const words = countWords(block.text ?? '')
    if (
      currentWords >= SAFETY_CHUNK_TARGET_WORDS &&
      currentBlocks.length > 0 &&
      block.type === 'p'
    ) {
      flush()
    }
    currentBlocks.push(block)
    currentWords += words
  }
  flush()

  return parts.length > 0 ? parts : [chapter]
}

export interface LayoutAnalysisResult {
  chapters: EpubChapterInput[]
  stats: ConversionStats
}

/**
 * Pure, Worker-safe statistical PDF layout reconstruction engine.
 * Implements top-down line clustering & artifact repair, recto/verso fuzzy
 * header/footer & scanner-noise removal, safer multi-column sorting,
 * pattern/font-size chapter & scene-break splitting, and paperback
 * paragraph/cross-page sentence reconstruction.
 */
export function analyzePdfLayout(
  pages: RawPdfPage[],
  outline: PdfOutlineEntry[],
  options: PdfConversionOptions,
): LayoutAnalysisResult {
  const startedAt =
    typeof performance !== 'undefined' ? performance.now() : Date.now()
  let headersFootersStripped = 0
  let multiColumnPagesDetected = 0
  let hyphensRepaired = 0

  const totalRawChars = pages.reduce(
    (sum, page) =>
      sum +
      page.spans.reduce((s, span) => s + normalizeSpanText(span.text).trim().length, 0),
    0,
  )
  const avgCharsPerPage = pages.length > 0 ? totalRawChars / pages.length : 0
  const isLikelyScanned = pages.length > 0 && avgCharsPerPage < 80

  // Step 1: Strictly sort & cluster spans top-to-bottom per page BEFORE margins/columns.
  const pageLinesList: Array<{ page: RawPdfPage; lines: VisualLine[] }> = []
  for (const page of pages) {
    const singleCluster = clusterSpansIntoLines(
      page.spans,
      page.pageNumber,
      'single',
    )
    if (options.detectMultiColumn) {
      const colResult = detectAndSortMultiColumn(page, singleCluster.lines)
      if (colResult.isMultiColumn) {
        multiColumnPagesDetected += 1
        hyphensRepaired += colResult.repaired
      } else {
        hyphensRepaired += singleCluster.repaired
      }
      pageLinesList.push({ page, lines: colResult.lines })
    } else {
      hyphensRepaired += singleCluster.repaired
      pageLinesList.push({ page, lines: singleCluster.lines })
    }
  }

  // Step 2: Detect repeating headers/footers across ALL, EVEN, and ODD pages with fuzzy matching.
  const allClusters: MarginCluster[] = []
  const evenClusters: MarginCluster[] = []
  const oddClusters: MarginCluster[] = []
  let evenPageCount = 0
  let oddPageCount = 0

  for (const page of pages) {
    if (page.pageNumber % 2 === 0) evenPageCount += 1
    else oddPageCount += 1
  }

  if (options.stripHeadersFooters && pages.length >= MIN_PAGES_FOR_ALL_RECURRENCE) {
    for (const { page, lines } of pageLinesList) {
      const topLimit = page.height * HEADER_FOOTER_ZONE
      const bottomLimit = page.height * (1 - HEADER_FOOTER_ZONE)
      const isEven = page.pageNumber % 2 === 0

      for (const line of lines) {
        const inMargin =
          line.y <= topLimit || line.y + line.height >= bottomLimit
        if (!inMargin) continue
        const trimmed = line.text.trim()
        if (!trimmed || BLANK_PAGE_RE.test(trimmed)) continue
        const key = normalizeMarginText(trimmed)
        if (!key) continue
        const isTiny = trimmed.length <= 3

        addToMarginClusters(allClusters, key, page.pageNumber, isTiny)
        if (isEven) {
          addToMarginClusters(evenClusters, key, page.pageNumber, isTiny)
        } else {
          addToMarginClusters(oddClusters, key, page.pageNumber, isTiny)
        }
      }
    }
  }

  const allThreshold = Math.ceil(pages.length * ALL_RECURRENCE_RATIO)
  const tinyThreshold = Math.max(2, Math.ceil(pages.length * TINY_HEADER_RECURRENCE_RATIO))
  const evenThreshold = Math.max(2, Math.ceil(evenPageCount * PARITY_RECURRENCE_RATIO))
  const oddThreshold = Math.max(2, Math.ceil(oddPageCount * PARITY_RECURRENCE_RATIO))

  const recurringAllKeys = allClusters
    .filter((c) => c.pages.size >= (c.isTiny ? tinyThreshold : allThreshold))
    .map((c) => c.key)
  const recurringEvenKeys =
    pages.length >= MIN_PAGES_FOR_PARITY_RECURRENCE
      ? evenClusters
          .filter((c) => c.pages.size >= evenThreshold)
          .map((c) => c.key)
      : []
  const recurringOddKeys =
    pages.length >= MIN_PAGES_FOR_PARITY_RECURRENCE
      ? oddClusters
          .filter((c) => c.pages.size >= oddThreshold)
          .map((c) => c.key)
      : []

  const matchesAnyCluster = (key: string, keys: string[]): boolean =>
    keys.some((clusterKey) => marginKeysMatch(key, clusterKey))

  const bodyLines: VisualLine[] = []
  for (const { page, lines } of pageLinesList) {
    const topLimit = page.height * HEADER_FOOTER_ZONE
    const bottomLimit = page.height * (1 - HEADER_FOOTER_ZONE)
    const parityKeys =
      page.pageNumber % 2 === 0 ? recurringEvenKeys : recurringOddKeys

    for (const line of lines) {
      if (options.stripHeadersFooters) {
        const trimmed = line.text.trim()
        if (BLANK_PAGE_RE.test(trimmed)) {
          headersFootersStripped += 1
          continue
        }
        const inMargin =
          line.y <= topLimit || line.y + line.height >= bottomLimit
        if (inMargin) {
          const isStandaloneNumber =
            trimmed.length <= 20 && STANDALONE_PAGE_NUMBER_RE.test(trimmed)
          const key = normalizeMarginText(trimmed)
          const isRecurring =
            key.length > 0 &&
            (matchesAnyCluster(key, recurringAllKeys) ||
              matchesAnyCluster(key, parityKeys))
          if (isStandaloneNumber || isRecurring) {
            headersFootersStripped += 1
            continue
          }
        }
      }
      bodyLines.push(line)
    }
  }

  // Step 3: Font-size mode, structural patterns, Roman scene breaks & outline matching.
  const bodyFontSizePt = computeBodyFontSizeMode(bodyLines)

  const outlineByKey = new Map<string, PdfOutlineEntry>()
  for (const entry of outline) {
    const key = normalizeHeadingKey(entry.title)
    if (key && !outlineByKey.has(key)) {
      outlineByKey.set(key, entry)
    }
  }

  const classifyHeading = (
    line: VisualLine,
    nextLine: VisualLine | undefined,
  ): 'h1' | 'h2' | null => {
    const trimmed = line.text.trim()
    const key = normalizeHeadingKey(trimmed)
    const outlineMatch = key ? outlineByKey.get(key) : undefined
    if (outlineMatch) {
      if (
        outlineMatch.pageNumber === undefined ||
        outlineMatch.pageNumber === line.pageNumber
      ) {
        return outlineMatch.level <= 1 ? 'h1' : 'h2'
      }
    }

    if (isStructuralChapterTitle(trimmed)) {
      return 'h1'
    }

    if (isRomanSceneBreak(trimmed, nextLine)) {
      return 'h2'
    }

    if (trimmed.length <= 90 && !/[,;]$/.test(trimmed)) {
      if (line.fontSize >= bodyFontSizePt * 1.25) {
        return 'h1'
      }
      if (line.fontSize >= bodyFontSizePt * 1.12) {
        return 'h2'
      }
    }

    return null
  }

  // Step 4: Body leading & per-page (recto/verso aware) left-margin / right-edge geometry.
  const headingFlags = bodyLines.map((line, i) =>
    classifyHeading(line, bodyLines[i + 1]),
  )

  const leadings: number[] = []
  const globalLefts: number[] = []
  const globalRights: number[] = []
  const pageLefts = new Map<number, number[]>()
  const pageRights = new Map<number, number[]>()

  for (let i = 0; i < bodyLines.length; i += 1) {
    const curr = bodyLines[i]
    if (headingFlags[i] === null) {
      const qLeft = quantizeMargin(curr.x)
      const rightEdge = curr.x + curr.width
      globalLefts.push(qLeft)
      globalRights.push(rightEdge)
      let pl = pageLefts.get(curr.pageNumber)
      if (!pl) {
        pl = []
        pageLefts.set(curr.pageNumber, pl)
      }
      pl.push(qLeft)
      let pr = pageRights.get(curr.pageNumber)
      if (!pr) {
        pr = []
        pageRights.set(curr.pageNumber, pr)
      }
      pr.push(rightEdge)
    }
    if (i > 0) {
      const prev = bodyLines[i - 1]
      if (prev.pageNumber === curr.pageNumber && prev.column === curr.column) {
        const dy = curr.y - prev.y
        if (dy > curr.fontSize * 0.6 && dy < curr.fontSize * 3.5) {
          leadings.push(dy)
        }
      }
    }
  }

  const medianLeading = computeMedian(leadings) || bodyFontSizePt * 1.35
  const globalLeftMode = computeMode(globalLefts, 54)
  const globalMaxRight =
    computePercentile(globalRights, 0.9) || globalLeftMode + 320
  const globalColWidth = Math.max(120, globalMaxRight - globalLeftMode)

  const getPageGeometry = (pageNumber: number): PageGeometry => {
    const pl = pageLefts.get(pageNumber)
    const pr = pageRights.get(pageNumber)
    if (!pl || !pr || pl.length < 4) {
      return {
        leftMarginX: globalLeftMode,
        maxRightEdge: globalMaxRight,
        columnWidth: globalColWidth,
      }
    }
    const leftMarginX = computeMode(pl, globalLeftMode)
    const maxRightEdge = computePercentile(pr, 0.9) || globalMaxRight
    return {
      leftMarginX,
      maxRightEdge,
      columnWidth: Math.max(120, maxRightEdge - leftMarginX),
    }
  }

  const indentThreshold = Math.max(8, bodyFontSizePt * 0.7)
  const isLineIndented = (line: VisualLine): boolean => {
    const geom = getPageGeometry(line.pageNumber)
    return line.x > geom.leftMarginX + indentThreshold
  }

  // Step 5: Reconstruct chapters, scene breaks, paragraphs, and cross-page continuations.
  let chapters: EpubChapterInput[] = []
  let currentBlocks: ContentBlock[] = []
  let currentTitle = 'Document'
  let pendingParagraph = ''
  let prevBodyLine: VisualLine | null = null
  let paragraphsReconstructed = 0

  const flushParagraph = () => {
    const cleaned = pendingParagraph.replace(/\s+/g, ' ').trim()
    if (cleaned) {
      currentBlocks.push({ type: 'p', text: cleaned })
      paragraphsReconstructed += 1
    }
    pendingParagraph = ''
    prevBodyLine = null
  }

  const flushChapter = () => {
    flushParagraph()
    if (currentBlocks.length > 0) {
      chapters.push({
        id: `ch-${chapters.length + 1}`,
        title: currentTitle,
        blocks: currentBlocks,
      })
      currentBlocks = []
    }
  }

  for (let i = 0; i < bodyLines.length; i += 1) {
    const line = bodyLines[i]
    const headingLevel = headingFlags[i]

    if (headingLevel) {
      flushParagraph()
      if (
        headingLevel === 'h1' &&
        options.splitChaptersByHeadings &&
        currentBlocks.length > 0
      ) {
        flushChapter()
      }
      if (
        headingLevel === 'h1' &&
        (currentBlocks.length === 0 || chapters.length === 0)
      ) {
        currentTitle = line.text
      }
      currentBlocks.push({ type: headingLevel, text: line.text })
      continue
    }

    if (!prevBodyLine) {
      pendingParagraph = line.text
      prevBodyLine = line
      continue
    }

    const samePageAndCol =
      prevBodyLine.pageNumber === line.pageNumber &&
      prevBodyLine.column === line.column
    const prevGeom = getPageGeometry(prevBodyLine.pageNumber)
    const prevRightEdge = prevBodyLine.x + prevBodyLine.width
    const prevEndsTerminal = TERMINAL_PUNCTUATION_RE.test(prevBodyLine.text)
    const prevIsShort =
      prevRightEdge < prevGeom.maxRightEdge - prevGeom.columnWidth * 0.14
    const currIndented = isLineIndented(line)

    let shouldBreakParagraph: boolean
    if (samePageAndCol) {
      const verticalGap = line.y - prevBodyLine.y
      const gapSpike = verticalGap > medianLeading * 1.35
      shouldBreakParagraph =
        gapSpike || currIndented || (prevEndsTerminal && prevIsShort)
    } else {
      // Cross-page transition: merge mid-sentence continuations seamlessly when unindented.
      if (!prevEndsTerminal && !currIndented) {
        shouldBreakParagraph = false
      } else {
        shouldBreakParagraph = currIndented || (prevEndsTerminal && prevIsShort)
      }
    }

    if (shouldBreakParagraph) {
      flushParagraph()
      pendingParagraph = line.text
      prevBodyLine = line
      continue
    }

    if (
      options.repairHyphenation &&
      TRAILING_HYPHEN_RE.test(pendingParagraph) &&
      LEADING_LOWER_RE.test(line.text)
    ) {
      pendingParagraph = `${pendingParagraph.replace(TRAILING_HYPHEN_RE, '$1')}${line.text}`
      hyphensRepaired += 1
    } else {
      pendingParagraph = `${pendingParagraph} ${line.text}`
    }
    prevBodyLine = line
  }

  flushChapter()

  // Safety fallback: prevent dumping a >6,000-word book into one massive XHTML chapter.
  if (chapters.length === 1) {
    chapters = splitLongChapterIntoParts(chapters[0])
  }

  const endedAt =
    typeof performance !== 'undefined' ? performance.now() : Date.now()
  const stats: ConversionStats = {
    pagesProcessed: pages.length,
    bodyFontSizePt,
    headersFootersStripped,
    multiColumnPagesDetected,
    hyphensRepaired,
    chaptersDetected: chapters.length,
    paragraphsReconstructed,
    avgCharsPerPage: Math.round(avgCharsPerPage),
    isLikelyScanned,
    elapsedMs: Math.max(0, Math.round(endedAt - startedAt)),
  }

  return { chapters, stats }
}
