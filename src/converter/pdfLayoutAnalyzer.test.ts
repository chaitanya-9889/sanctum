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
          makeSpan('Prior Distributions', 60, 160, 14, 200),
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
})
