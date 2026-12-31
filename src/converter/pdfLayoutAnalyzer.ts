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

const HEADER_FOOTER_ZONE = 0.12
const MIN_PAGES_FOR_RECURRENCE = 4
const RECURRENCE_RATIO = 0.35

const STANDALONE_PAGE_NUMBER_RE =
  /^[-–—[\]()\s]*(?:page\s*)?(?:\d+|[ivxlcdm]{1,7})(?:\s*(?:of|\/)\s*\d+)?[-–—[\]()\s]*$/i
const TERMINAL_PUNCTUATION_RE = /[.!?:][”’"')\]\s]*$/
const TRAILING_HYPHEN_RE = /([A-Za-z])[-‐‑]$/
const LEADING_LOWER_RE = /^[a-z]/

function quantizeFontSize(size: number): number {
  const safe = Number.isFinite(size) && size > 0 ? size : 11
  return Math.round(safe * 2) / 2
}

function normalizeMarginText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\bpage\s+\d+(?:\s+of\s+\d+)?\b/g, 'page #')
    .replace(/\b\d+\b/g, '#')
    .replace(/\b[ivxlcdm]{2,7}\b/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeHeadingKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function joinSpansOnLine(spans: RawTextSpan[]): string {
  if (spans.length === 0) return ''
  const sorted = [...spans].sort((a, b) => a.x - b.x)
  let out = sorted[0].text
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1]
    const curr = sorted[i]
    if (!curr.text) continue
    const gap = curr.x - (prev.x + prev.width)
    const spaceThreshold = Math.max(1.2, Math.min(prev.fontSize, curr.fontSize) * 0.18)
    const needsSpace =
      gap > spaceThreshold && !out.endsWith(' ') && !curr.text.startsWith(' ')
    out += needsSpace ? ` ${curr.text}` : curr.text
  }
  return out.replace(/\s+/g, ' ').trim()
}

function clusterSpansIntoLines(
  spans: RawTextSpan[],
  pageNumber: number,
  column: VisualLine['column'],
): VisualLine[] {
  const clean = spans.filter((span) => span.text.trim().length > 0)
  if (clean.length === 0) return []

  const sorted = [...clean].sort((a, b) => a.y - b.y || a.x - b.x)
  const groups: RawTextSpan[][] = []

  for (const span of sorted) {
    const lastGroup = groups[groups.length - 1]
    if (!lastGroup) {
      groups.push([span])
      continue
    }
    const refY =
      lastGroup.reduce((sum, s) => sum + s.y, 0) / lastGroup.length
    const refFont =
      lastGroup.reduce((sum, s) => sum + s.fontSize, 0) / lastGroup.length
    const tolerance = Math.max(3, Math.min(refFont, span.fontSize) * 0.45)
    if (Math.abs(span.y - refY) <= tolerance) {
      lastGroup.push(span)
    } else {
      groups.push([span])
    }
  }

  return groups
    .map((group) => {
      const text = joinSpansOnLine(group)
      if (!text) return null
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
        text,
        spans: group,
      } satisfies VisualLine
    })
    .filter((line): line is VisualLine => line !== null)
    .sort((a, b) => a.y - b.y || a.x - b.x)
}

function detectAndSortMultiColumn(page: RawPdfPage): {
  lines: VisualLine[]
  isMultiColumn: boolean
} {
  const usable = page.spans.filter((s) => s.text.trim().length > 0)
  if (usable.length < 8 || page.width <= 0) {
    return {
      lines: clusterSpansIntoLines(usable, page.pageNumber, 'single'),
      isMultiColumn: false,
    }
  }

  const gutterMin = page.width * 0.35
  const gutterMax = page.width * 0.65
  const step = Math.max(4, page.width * 0.02)
  const gutterHalf = Math.max(6, page.width * 0.012)

  // Ignore wide full-width spanning lines (e.g., centered title/abstract) when locating a column gutter.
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
    if (crossings > Math.max(1, Math.floor(narrowSpans.length * 0.08))) continue

    // Verify spans genuinely overlap vertically across both columns (not staggered single-column lines).
    const leftYs = clusterSpansIntoLines(leftSpans, page.pageNumber, 'left')
    const rightYs = clusterSpansIntoLines(rightSpans, page.pageNumber, 'right')
    if (leftYs.length < 3 || rightYs.length < 3) continue

    let verticalPairs = 0
    for (const lLine of leftYs) {
      if (rightYs.some((rLine) => Math.abs(rLine.y - lLine.y) <= Math.max(8, lLine.fontSize))) {
        verticalPairs += 1
      }
    }
    if (verticalPairs < 2) continue

    const score = verticalPairs * 2 + Math.min(leftYs.length, rightYs.length) - crossings * 3
    if (score > bestScore) {
      bestScore = score
      bestGutter = g
    }
  }

  if (bestGutter === null) {
    return {
      lines: clusterSpansIntoLines(usable, page.pageNumber, 'single'),
      isMultiColumn: false,
    }
  }

  const leftColSpans: RawTextSpan[] = []
  const rightColSpans: RawTextSpan[] = []
  const spanningSpans: RawTextSpan[] = []

  for (const s of usable) {
    const rightEdge = s.x + s.width
    const crossesGutter = s.x < bestGutter - gutterHalf && rightEdge > bestGutter + gutterHalf
    if (crossesGutter || s.width >= page.width * 0.55) {
      spanningSpans.push(s)
    } else if (s.x + s.width / 2 <= bestGutter) {
      leftColSpans.push(s)
    } else {
      rightColSpans.push(s)
    }
  }

  const leftLines = clusterSpansIntoLines(leftColSpans, page.pageNumber, 'left')
  const rightLines = clusterSpansIntoLines(rightColSpans, page.pageNumber, 'right')
  const spanningLines = clusterSpansIntoLines(spanningSpans, page.pageNumber, 'single')

  const colTopY = Math.min(
    leftLines[0]?.y ?? Infinity,
    rightLines[0]?.y ?? Infinity,
  )
  const colBottomY = Math.max(
    leftLines[leftLines.length - 1]?.y ?? -Infinity,
    rightLines[rightLines.length - 1]?.y ?? -Infinity,
  )

  const topSpanning = spanningLines.filter((line) => line.y < colTopY - 2)
  const bottomSpanning = spanningLines.filter((line) => line.y > colBottomY + 2)
  const middleSpanning = spanningLines.filter(
    (line) => line.y >= colTopY - 2 && line.y <= colBottomY + 2,
  )

  // Keep spanning titles above columns, then left column top-to-bottom, right column top-to-bottom, then footer spans.
  const ordered = [
    ...topSpanning,
    ...middleSpanning.sort((a, b) => a.y - b.y),
    ...leftLines,
    ...rightLines,
    ...bottomSpanning,
  ]

  return { lines: ordered, isMultiColumn: true }
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid]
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

export interface LayoutAnalysisResult {
  chapters: EpubChapterInput[]
  stats: ConversionStats
}

/**
 * Pure, Worker-safe statistical PDF layout reconstruction engine.
 * Implements repeating header/footer removal, multi-column detection & sorting,
 * font-size mode heading/chapter detection, paragraph & hyphenation repair, and
 * scanned-PDF flagging.
 */
export function analyzePdfLayout(
  pages: RawPdfPage[],
  outline: PdfOutlineEntry[],
  options: PdfConversionOptions,
): LayoutAnalysisResult {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
  let headersFootersStripped = 0
  let multiColumnPagesDetected = 0
  let hyphensRepaired = 0

  const totalRawChars = pages.reduce(
    (sum, page) =>
      sum + page.spans.reduce((s, span) => s + span.text.trim().length, 0),
    0,
  )
  const avgCharsPerPage = pages.length > 0 ? totalRawChars / pages.length : 0
  const isLikelyScanned = pages.length > 0 && avgCharsPerPage < 80

  // Step 1: Collect page lines (with optional multi-column detection/sorting)
  const pageLinesList: Array<{ page: RawPdfPage; lines: VisualLine[] }> = []
  for (const page of pages) {
    if (options.detectMultiColumn) {
      const { lines, isMultiColumn } = detectAndSortMultiColumn(page)
      if (isMultiColumn) multiColumnPagesDetected += 1
      pageLinesList.push({ page, lines })
    } else {
      pageLinesList.push({
        page,
        lines: clusterSpansIntoLines(page.spans, page.pageNumber, 'single'),
      })
    }
  }

  // Step 2: Identify repeating headers and footers across pages
  const recurringMarginKeys = new Set<string>()
  if (options.stripHeadersFooters && pages.length >= MIN_PAGES_FOR_RECURRENCE) {
    const keyPageSets = new Map<string, Set<number>>()
    for (const { page, lines } of pageLinesList) {
      const topLimit = page.height * HEADER_FOOTER_ZONE
      const bottomLimit = page.height * (1 - HEADER_FOOTER_ZONE)
      for (const line of lines) {
        const inMargin = line.y <= topLimit || line.y + line.height >= bottomLimit
        if (!inMargin) continue
        const key = normalizeMarginText(line.text)
        if (!key) continue
        let set = keyPageSets.get(key)
        if (!set) {
          set = new Set<number>()
          keyPageSets.set(key, set)
        }
        set.add(page.pageNumber)
      }
    }

    const threshold = Math.ceil(pages.length * RECURRENCE_RATIO)
    for (const [key, pageSet] of keyPageSets.entries()) {
      if (pageSet.size >= threshold) {
        recurringMarginKeys.add(key)
      }
    }
  }

  const bodyLines: VisualLine[] = []
  for (const { page, lines } of pageLinesList) {
    const topLimit = page.height * HEADER_FOOTER_ZONE
    const bottomLimit = page.height * (1 - HEADER_FOOTER_ZONE)
    for (const line of lines) {
      if (options.stripHeadersFooters) {
        const inMargin = line.y <= topLimit || line.y + line.height >= bottomLimit
        if (inMargin) {
          const isStandaloneNumber =
            STANDALONE_PAGE_NUMBER_RE.test(line.text) && line.text.length <= 20
          const isRecurring = recurringMarginKeys.has(normalizeMarginText(line.text))
          if (isStandaloneNumber || isRecurring) {
            headersFootersStripped += 1
            continue
          }
        }
      }
      bodyLines.push(line)
    }
  }

  // Step 3: Font-size mode & outline matching for headings / chapter breaks
  const bodyFontSizePt = computeBodyFontSizeMode(bodyLines)

  const outlineByKey = new Map<string, PdfOutlineEntry>()
  for (const entry of outline) {
    const key = normalizeHeadingKey(entry.title)
    if (key && !outlineByKey.has(key)) {
      outlineByKey.set(key, entry)
    }
  }

  const classifyHeading = (line: VisualLine): 'h1' | 'h2' | null => {
    const key = normalizeHeadingKey(line.text)
    const outlineMatch = key ? outlineByKey.get(key) : undefined
    if (outlineMatch) {
      if (
        outlineMatch.pageNumber === undefined ||
        outlineMatch.pageNumber === line.pageNumber
      ) {
        return outlineMatch.level <= 1 ? 'h1' : 'h2'
      }
    }

    if (line.text.length <= 160 && line.fontSize >= bodyFontSizePt * 1.35) {
      return 'h1'
    }
    if (line.text.length <= 180 && line.fontSize >= bodyFontSizePt * 1.15) {
      return 'h2'
    }
    return null
  }

  // Compute median leading and typical line width across normal body lines
  const leadings: number[] = []
  const bodyWidths: number[] = []
  for (let i = 0; i < bodyLines.length; i += 1) {
    const curr = bodyLines[i]
    if (classifyHeading(curr) === null) {
      bodyWidths.push(curr.width)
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
  const medianWidth = computeMedian(bodyWidths) || 320

  // Step 4: Reconstruct chapters, headings, and paragraphs with hyphenation repair
  const chapters: EpubChapterInput[] = []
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
    const headingLevel = classifyHeading(line)

    if (headingLevel) {
      flushParagraph()
      if (
        headingLevel === 'h1' &&
        options.splitChaptersByHeadings &&
        currentBlocks.length > 0
      ) {
        flushChapter()
      }
      if (headingLevel === 'h1' && (currentBlocks.length === 0 || chapters.length === 0)) {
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
    const verticalGap = samePageAndCol ? line.y - prevBodyLine.y : medianLeading
    const gapSpike = samePageAndCol && verticalGap > medianLeading * 1.35
    const indentShift =
      samePageAndCol && line.x - prevBodyLine.x >= bodyFontSizePt * 0.9
    const shortTerminalLine =
      TERMINAL_PUNCTUATION_RE.test(prevBodyLine.text) &&
      prevBodyLine.width < medianWidth * 0.82

    if (gapSpike || indentShift || shortTerminalLine) {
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

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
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
