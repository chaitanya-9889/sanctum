import { describe, expect, it } from 'vitest'
import {
  isGzippedBytes,
  parseOcrLanguageFromFileName,
  validateOcrLangCode,
} from './ocrModelStorage'
import { analyzePdfLayout } from './pdfLayoutAnalyzer'
import {
  computeOcrRenderScale,
  mapTesseractPageToRawPdfPage,
  type OcrPageLike,
} from './pdfOcr'
import { DEFAULT_PDF_CONVERSION_OPTIONS } from './types'

describe('ocrModelStorage helpers', () => {
  it('parses valid .traineddata and .traineddata.gz language filenames', () => {
    expect(parseOcrLanguageFromFileName('eng.traineddata.gz')).toEqual({
      lang: 'eng',
      gzipped: true,
    })
    expect(parseOcrLanguageFromFileName('FRA_BEST.TRAINEDDATA')).toEqual({
      lang: 'fra_best',
      gzipped: false,
    })
    expect(validateOcrLangCode('  DEU  ')).toBe('deu')
  })

  it('rejects unsupported extensions and unsafe language names', () => {
    expect(() => parseOcrLanguageFromFileName('eng.zip')).toThrow()
    expect(() => parseOcrLanguageFromFileName('../evil.traineddata.gz')).toThrow()
    expect(() => validateOcrLangCode('a')).toThrow()
    expect(() => validateOcrLangCode('eng;rm')).toThrow()
  })

  it('detects gzip magic bytes accurately', () => {
    expect(isGzippedBytes(new Uint8Array([0x1f, 0x8b, 0x08]))).toBe(true)
    expect(isGzippedBytes(new Uint8Array([0x50, 0x4b, 0x03]))).toBe(false)
    expect(isGzippedBytes(new Uint8Array([0x1f]))).toBe(false)
  })
})

describe('pdfOcr helpers', () => {
  it('caps OCR render scale cleanly so oversized pages do not OOM', () => {
    expect(computeOcrRenderScale(600, 800)).toBe(2.0)
    expect(computeOcrRenderScale(1800, 2400)).toBe(1.0)
    expect(computeOcrRenderScale(800, 1600)).toBe(1.5)
  })

  it('maps Tesseract bounding boxes into RawPdfPage spans that flow into analyzePdfLayout', () => {
    // Simulated 1200x1600px OCR canvas for a 600x800pt PDF page (2x scale)
    const mockOcrPage: OcrPageLike = {
      blocks: [
        {
          paragraphs: [
            {
              lines: [
                {
                  text: 'Network Defense Basics',
                  bbox: { x0: 120, y0: 180, x1: 680, y1: 230 }, // height 50px -> 25pt -> ~21.25pt font
                },
                {
                  text: '   ',
                  bbox: { x0: 120, y0: 250, x1: 200, y1: 270 },
                },
              ],
            },
            {
              lines: [
                {
                  text: 'Zero trust architecture assumes every network segment may already be compro-',
                  bbox: { x0: 120, y0: 300, x1: 1020, y1: 326 }, // 26px -> 13pt -> ~11pt font
                },
                {
                  text: 'mised and verifies each request explicitly.',
                  bbox: { x0: 120, y0: 334, x1: 760, y1: 360 },
                },
                {
                  text: 'Least privilege limits blast radius across services.',
                  bbox: { x0: 120, y0: 420, x1: 820, y1: 446 },
                },
              ],
            },
          ],
        },
      ],
    }

    const rawPage = mapTesseractPageToRawPdfPage(
      mockOcrPage,
      1,
      600,
      800,
      1200,
      1600,
    )

    expect(rawPage.spans).toHaveLength(4)
    expect(rawPage.spans[0].x).toBe(60)
    expect(rawPage.spans[0].y).toBe(90)
    expect(rawPage.spans[0].width).toBe(280)
    expect(rawPage.spans[0].fontSize).toBeCloseTo(21.25, 1)

    const { chapters, stats } = analyzePdfLayout(
      [rawPage],
      [],
      DEFAULT_PDF_CONVERSION_OPTIONS,
    )

    expect(stats.chaptersDetected).toBe(1)
    expect(stats.hyphensRepaired).toBe(1)
    expect(chapters[0].title).toBe('Network Defense Basics')
    expect(chapters[0].blocks?.[0]).toEqual({
      type: 'h1',
      text: 'Network Defense Basics',
    })
    const paragraphs = chapters[0].blocks?.filter((b) => b.type === 'p') ?? []
    expect(paragraphs[0].text).toContain('compromised and verifies')
    expect(paragraphs[1].text).toBe(
      'Least privilege limits blast radius across services.',
    )
  })

  it('handles null OCR blocks without throwing', () => {
    const empty = mapTesseractPageToRawPdfPage(
      { blocks: null },
      2,
      600,
      800,
      1200,
      1600,
    )
    expect(empty.spans).toEqual([])
    expect(empty.pageNumber).toBe(2)
  })
})
