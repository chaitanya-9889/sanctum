import { describe, expect, it } from 'vitest'
import { analyzePdfLayout } from './pdfLayoutAnalyzer'
import {
  DEFAULT_PDF_CONVERSION_OPTIONS,
  type RawPdfPage,
  type RawTextSpan,
} from './types'

function makeSpan(
  text: string,
  x: number,
  y: number,
  fontSize = 11,
  width = text.length * fontSize * 0.52,
): RawTextSpan {
  return { text, x, y, width, height: fontSize, fontSize }
}

function getChapterText(blocks: Array<{ text?: string }>): string {
  return blocks.map((b) => b.text ?? '').join(' ')
}

describe('pdfLayoutAnalyzer', () => {
  it('strips repeating headers, footers, and standalone page numbers across pages', () => {
    const pages: RawPdfPage[] = [1, 2, 3, 4].map((pageNumber) => ({
      pageNumber,
      width: 600,
      height: 800,
      spans: [
        makeSpan('Applied Cryptography Journal', 80, 24, 9),
        makeSpan(
          `Body sentence on page ${pageNumber} discusses key exchange protocols with enough detail for layout testing.`,
          60,
          180,
          11,
          460,
        ),
        makeSpan(
          `A second body line on page ${pageNumber} elaborates on forward secrecy and ephemeral Diffie-Hellman keys.`,
          60,
          196,
          11,
          460,
        ),
        makeSpan(`Page ${pageNumber} of 4`, 260, 760, 9),
        makeSpan(String(pageNumber), 520, 760, 9),
      ],
    }))

    const { chapters, stats } = analyzePdfLayout(
      pages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    // 4 headers + 4 "Page X of 4" + 4 standalone page numbers = 12 stripped lines
    expect(stats.headersFootersStripped).toBeGreaterThanOrEqual(8)
    expect(stats.isLikelyScanned).toBe(false)

    const allText = chapters.map((ch) => getChapterText(ch.blocks ?? [])).join(' ')
    expect(allText).not.toContain('Applied Cryptography Journal')
    expect(allText).not.toContain('Page 1 of 4')
    expect(allText).toContain('key exchange protocols')
  })

  it('detects body font-size mode, promotes headings, matches outline, and splits chapters', () => {
    const pages: RawPdfPage[] = [
      {
        pageNumber: 1,
        width: 600,
        height: 800,
        spans: [
          makeSpan('Foundations of Bayesian Inference', 60, 110, 18, 360),
          makeSpan('Prior Distributions', 60, 160, 13, 200),
          makeSpan(
            'Bayesian inference updates our beliefs as new empirical evidence arrives over repeated observations.',
            60,
            195,
            11,
            460,
          ),
          makeSpan(
            'Selecting informative priors requires careful domain expertise and thorough sensitivity checks.',
            60,
            211,
            11,
            460,
          ),
          makeSpan('Markov Chain Monte Carlo', 60, 320, 18, 300),
          makeSpan(
            'When closed-form posteriors remain intractable, sampling algorithms approximate the target distribution.',
            60,
            355,
            11,
            460,
          ),
          makeSpan(
            'Metropolis-Hastings and Hamiltonian Monte Carlo scale well to high-dimensional statistical models.',
            60,
            371,
            11,
            460,
          ),
        ],
      },
    ]

    const { chapters, stats } = analyzePdfLayout(
      pages,
      [{ title: 'Markov Chain Monte Carlo', level: 1, pageNumber: 1 }],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    expect(stats.bodyFontSizePt).toBe(11)
    expect(stats.chaptersDetected).toBe(2)
    expect(chapters[0].title).toBe('Foundations of Bayesian Inference')
    expect(chapters[0].blocks?.some((b) => b.type === 'h1')).toBe(true)
    expect(chapters[0].blocks?.some((b) => b.type === 'h2' && b.text === 'Prior Distributions')).toBe(true)
    expect(chapters[1].title).toBe('Markov Chain Monte Carlo')
    expect(chapters[1].blocks?.[0]).toEqual({
      type: 'h1',
      text: 'Markov Chain Monte Carlo',
    })
  })

  it('sorts two-column pages left-to-right while preserving full-width spanning titles', () => {
    const pages: RawPdfPage[] = [
      {
        pageNumber: 1,
        width: 600,
        height: 800,
        spans: [
          makeSpan('Attention Models for Intrusion Detection', 60, 90, 16, 480),
          makeSpan('LEFT_ONE first sentence of column one', 40, 160, 10, 220),
          makeSpan('LEFT_TWO second sentence of column one', 40, 176, 10, 220),
          makeSpan('LEFT_THREE third sentence of column one', 40, 192, 10, 220),
          makeSpan('LEFT_FOUR fourth sentence of column one', 40, 208, 10, 220),
          makeSpan('RIGHT_ONE first sentence of column two', 330, 160, 10, 220),
          makeSpan('RIGHT_TWO second sentence of column two', 330, 176, 10, 220),
          makeSpan('RIGHT_THREE third sentence of column two', 330, 192, 10, 220),
          makeSpan('RIGHT_FOUR fourth sentence of column two', 330, 208, 10, 220),
        ],
      },
    ]

    const { chapters, stats } = analyzePdfLayout(
      pages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    expect(stats.multiColumnPagesDetected).toBe(1)
    const combined = chapters.map((ch) => getChapterText(ch.blocks ?? [])).join(' ')
    const titleIdx = combined.indexOf('Attention Models for Intrusion Detection')
    const leftEndIdx = combined.indexOf('LEFT_FOUR')
    const rightStartIdx = combined.indexOf('RIGHT_ONE')
    expect(titleIdx).toBeGreaterThanOrEqual(0)
    expect(titleIdx).toBeLessThan(leftEndIdx)
    expect(leftEndIdx).toBeLessThan(rightStartIdx)
  })

  it('repairs end-of-line hyphenation and splits paragraphs on gap spikes and indents', () => {
    const pages: RawPdfPage[] = [
      {
        pageNumber: 1,
        width: 600,
        height: 800,
        spans: [
          makeSpan('The gradient boosting algo-', 60, 100, 11, 420),
          makeSpan('rithm converges quickly when regular-', 60, 116, 11, 420),
          makeSpan('ization parameters are tuned carefully.', 60, 132, 11, 420),
          // Vertical gap spike (132 -> 170 = 38px vs 16px median)
          makeSpan('Second paragraph starts after a vertical gap.', 60, 170, 11, 420),
          // First-line indentation shift (60 -> 84 = +24px >= 0.9 * 11)
          makeSpan('Third paragraph begins with an indent.', 84, 186, 11, 400),
        ],
      },
    ]

    const { chapters, stats } = analyzePdfLayout(
      pages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    expect(stats.hyphensRepaired).toBe(2)
    expect(stats.paragraphsReconstructed).toBe(3)
    const paragraphs = chapters[0].blocks?.filter((b) => b.type === 'p') ?? []
    expect(paragraphs[0].text).toBe(
      'The gradient boosting algorithm converges quickly when regularization parameters are tuned carefully.',
    )
    expect(paragraphs[1].text).toBe(
      'Second paragraph starts after a vertical gap.',
    )
    expect(paragraphs[2].text).toBe('Third paragraph begins with an indent.')
  })

  it('flags low-text PDFs as likely image-scanned', () => {
    const pages: RawPdfPage[] = [
      {
        pageNumber: 1,
        width: 600,
        height: 800,
        spans: [makeSpan('Scan page 1', 50, 50, 11, 60)],
      },
      {
        pageNumber: 2,
        width: 600,
        height: 800,
        spans: [],
      },
    ]

    const { stats } = analyzePdfLayout(
      pages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    expect(stats.isLikelyScanned).toBe(true)
    expect(stats.avgCharsPerPage).toBeLessThan(80)
  })

  it('strips alternating even/odd running headers with OCR typos and tiny dingbat headers', () => {
    const pages: RawPdfPage[] = [1, 2, 3, 4, 5, 6, 7, 8].map((pageNumber) => {
      const isEven = pageNumber % 2 === 0
      const header = isEven
        ? pageNumber === 6
          ? 'Agatha Chuistic' // OCR typo (edit distance 2 from "Agatha Christie")
          : 'Agatha Christie'
        : pageNumber === 5
          ? 'And Then There Wcre None' // OCR typo (edit distance 1)
          : 'And Then There Were None'

      return {
        pageNumber,
        width: 600,
        height: 800,
        spans: [
          makeSpan(header, 190, 32, 9),
          makeSpan('p q', 285, 760, 8),
          makeSpan(
            `Narrative line on page ${pageNumber} continues across the paperback width with steady spacing.`,
            72,
            200,
            11,
            456,
          ),
          makeSpan(
            `Second line on page ${pageNumber} keeps the main body column well inside the margins.`,
            72,
            216,
            11,
            456,
          ),
        ],
      }
    })

    const { chapters, stats } = analyzePdfLayout(
      pages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    const allText = chapters.map((ch) => getChapterText(ch.blocks ?? [])).join(' ')
    expect(allText).not.toContain('Agatha Christie')
    expect(allText).not.toContain('Agatha Chuistic')
    expect(allText).not.toContain('And Then There Were None')
    expect(allText).not.toContain('And Then There Wcre None')
    expect(allText).not.toContain('p q')
    expect(allText).toContain('Narrative line on page 1')
    expect(stats.headersFootersStripped).toBeGreaterThanOrEqual(16)
  })

  it('sorts out-of-order stream spans strictly top-to-bottom and strips BLANKPAGE markers', () => {
    const pages: RawPdfPage[] = [
      {
        pageNumber: 1,
        width: 600,
        height: 800,
        spans: [
          // Intentionally scrambled PDF stream order
          makeSpan('third sentence.', 72, 232, 11, 160),
          makeSpan('42', 290, 740, 9, 18),
          makeSpan('■BLANKPAGE 28■', 210, 410, 10, 110),
          makeSpan('First line starts cleanly here', 72, 200, 11, 420),
          makeSpan('second line keeps flowing before the', 72, 216, 11, 420),
          // Slight baseline jitter + tight gap that should still insert a space
          makeSpan('was', 72, 250, 11, 20),
          makeSpan('the', 95, 252, 11, 18),
        ],
      },
    ]

    const { chapters, stats } = analyzePdfLayout(
      pages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    const allText = chapters.map((ch) => getChapterText(ch.blocks ?? [])).join(' ')
    expect(allText).not.toContain('BLANKPAGE')
    expect(allText).not.toContain('42')
    expect(allText).toContain('First line starts cleanly here second line keeps flowing before the third sentence.')
    expect(allText).toContain('was the')
    expect(stats.headersFootersStripped).toBeGreaterThanOrEqual(2)
  })

  it('repairs mid-word soft-hyphen and replacement-char artifacts plus EOL hyphens', () => {
    const pages: RawPdfPage[] = [
      {
        pageNumber: 1,
        width: 600,
        height: 800,
        spans: [
          makeSpan('More impor\uFFFDtantly, Provi\u00ADdence kept watch\u200B.', 72, 180, 11, 430),
          makeSpan('The detective noticed an unusual\u00A0clue be\uFFFD', 72, 196, 11, 430),
          makeSpan('hind the locked library door.', 72, 212, 11, 260),
        ],
      },
    ]

    const { chapters, stats } = analyzePdfLayout(
      pages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    const allText = chapters.map((ch) => getChapterText(ch.blocks ?? [])).join(' ')
    expect(allText).toContain('importantly')
    expect(allText).toContain('Providence')
    expect(allText).toContain('unusual clue behind')
    expect(allText).not.toContain('\uFFFD')
    expect(allText).not.toContain('\u00AD')
    expect(allText).not.toContain('\u200B')
    expect(stats.hyphensRepaired).toBe(3)
  })

  it('splits chapters by structural patterns even near body font size and keeps Roman scene breaks as h2', () => {
    const pages: RawPdfPage[] = [
      {
        pageNumber: 1,
        width: 600,
        height: 800,
        spans: [
          makeSpan("Author's Note", 72, 160, 11, 100),
          makeSpan(
            'This story was revised carefully for readers seeking a clear electronic edition.',
            72,
            190,
            11,
            450,
          ),
          makeSpan('Chapter 1', 72, 250, 12, 75),
          makeSpan(
            'The train pulled out of the station as heavy fog settled across the valley.',
            72,
            280,
            11,
            450,
          ),
          makeSpan('II', 290, 320, 11, 14),
          makeSpan('Inside the dining car, voices dropped to a whisper.', 72, 350, 11, 420),
          makeSpan('III', 290, 390, 11, 18),
          makeSpan('I', 72, 420, 11, 6),
          makeSpan('walked slowly back down the narrow corridor.', 84, 436, 11, 320),
          makeSpan('Chapter 2', 72, 490, 11.5, 75),
          makeSpan(
            'Morning light revealed footprints leading straight toward the locked greenhouse.',
            72,
            520,
            11,
            450,
          ),
          makeSpan('Epilogue', 72, 580, 11, 64),
          makeSpan(
            'Years later, the old stationmaster finally shared the missing telegram.',
            72,
            610,
            11,
            450,
          ),
        ],
      },
    ]

    const { chapters, stats } = analyzePdfLayout(
      pages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    expect(stats.chaptersDetected).toBe(4)
    expect(chapters.map((c) => c.title)).toEqual([
      "Author's Note",
      'Chapter 1',
      'Chapter 2',
      'Epilogue',
    ])
    const ch1Blocks = chapters[1].blocks ?? []
    expect(ch1Blocks.some((b) => b.type === 'h2' && b.text === 'II')).toBe(true)
    expect(ch1Blocks.some((b) => b.type === 'h2' && b.text === 'III')).toBe(true)
    // Standalone "I" followed by lowercase "walked..." must NOT become a scene break
    expect(ch1Blocks.some((b) => b.type === 'h2' && b.text === 'I')).toBe(false)
  })

  it('preserves indented dialogue paragraphs and merges cross-page mid-sentence continuations', () => {
    const pages: RawPdfPage[] = [
      {
        pageNumber: 1,
        width: 600,
        height: 800,
        spans: [
          makeSpan('The room remained silent while everyone stared across the oak table.', 72, 180, 11, 456),
          makeSpan('“Did you lock the terrace?” asked the inspector.', 96, 196, 11, 300),
          makeSpan('“Before midnight,” replied the butler quietly.', 96, 212, 11, 290),
          makeSpan('She folded the handwritten letter and carefully tucked it inside her', 72, 228, 11, 456),
        ],
      },
      {
        pageNumber: 2,
        width: 600,
        height: 800,
        spans: [
          makeSpan('coat pocket before stepping out into the rain along the gravel drive.', 72, 180, 11, 456),
          makeSpan('Nobody followed her past the iron gate that evening.', 72, 196, 11, 420),
          makeSpan('“Wait until dawn,” he murmured to himself.', 96, 212, 11, 280),
        ],
      },
    ]

    const { chapters } = analyzePdfLayout(
      pages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    const paragraphs = (chapters[0].blocks ?? [])
      .filter((b) => b.type === 'p')
      .map((b) => b.text)

    expect(paragraphs).toEqual([
      'The room remained silent while everyone stared across the oak table.',
      '“Did you lock the terrace?” asked the inspector.',
      '“Before midnight,” replied the butler quietly.',
      'She folded the handwritten letter and carefully tucked it inside her coat pocket before stepping out into the rain along the gravel drive. Nobody followed her past the iron gate that evening.',
      '“Wait until dawn,” he murmured to himself.',
    ])
  })

  it('does not falsely classify single-column dialogue as multi-column and chunks >6000-word single chapters', () => {
    const dialoguePage: RawPdfPage = {
      pageNumber: 1,
      width: 600,
      height: 800,
      spans: Array.from({ length: 12 }, (_, idx) =>
        makeSpan(
          `“Line ${idx + 1} of dialogue stays left aligned.”`,
          idx % 2 === 0 ? 96 : 72,
          160 + idx * 16,
          11,
          220,
        ),
      ),
    }
    const dialogueResult = analyzePdfLayout(
      [dialoguePage],
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )
    expect(dialogueResult.stats.multiColumnPagesDetected).toBe(0)

    // Build a >6,000-word headingless document inside safe body bounds (y = 160..592)
    // to exercise the safety chunking fallback without hitting 15% header/footer zones.
    const longSpans: RawTextSpan[] = []
    for (let i = 0; i < 700; i += 1) {
      longSpans.push(
        makeSpan(
          `word${i} alpha beta gamma delta epsilon zeta eta theta iota kappa.`,
          i % 5 === 0 ? 96 : 72,
          160 + (i % 28) * 16,
          11,
          i % 5 === 0 ? 416 : 440,
        ),
      )
    }
    const longPages: RawPdfPage[] = []
    for (let p = 0; p < 25; p += 1) {
      longPages.push({
        pageNumber: p + 1,
        width: 600,
        height: 800,
        spans: longSpans.slice(p * 28, (p + 1) * 28).map((span, row) => ({
          ...span,
          y: 160 + row * 16,
        })),
      })
    }
    const chunked = analyzePdfLayout(
      longPages,
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )
    expect(chunked.chapters.length).toBeGreaterThanOrEqual(2)
    expect(chunked.stats.chaptersDetected).toBe(chunked.chapters.length)
  })
})
