import { describe, expect, it } from 'vitest'
import { buildEpub3 } from './epubPackager'
import {
  buildPrintableHtmlFromEpub,
  DEFAULT_PDF_EXPORT_OPTIONS,
} from './epubToPdf'

const TINY_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0,
  0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120,
  156, 99, 248, 207, 192, 0, 0, 3, 1, 1, 0, 24, 221, 141, 176, 0, 0, 0, 0, 73,
  69, 78, 68, 174, 66, 96, 130,
])

const UNSAFE_SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><script>alert(1)</script><rect width="80" height="40" fill="#38bdf8" onclick="alert(2)"/></svg>',
)

function buildSecurityTestEpub(): Blob {
  const built = buildEpub3({
    title: 'Print Security Handbook',
    author: 'Sanctum Press',
    coverImageId: 'cover',
    images: [
      {
        id: 'cover',
        filename: 'cover.png',
        mediaType: 'image/png',
        data: TINY_PNG,
      },
      {
        id: 'fig1',
        filename: 'diagram.svg',
        mediaType: 'image/svg+xml',
        data: UNSAFE_SVG,
      },
    ],
    chapters: [
      {
        id: 'ch-1',
        title: 'Trust Boundaries',
        xhtmlBody: [
          '<h1>Trust Boundaries</h1>',
          '<p>Local vector print rendering keeps book content offline.</p>',
          '<img src="../images/diagram.svg" alt="Architecture diagram" />',
          '<img src="https://evil.example/tracker.png" alt="Tracker" />',
          '<p><a href="https://evil.example/out">External link</a></p>',
          '<p><a href="javascript:alert(9)">Bad link</a></p>',
          '<script>window.pwned = true;</script>',
          '<img src="../images/cover.png" onerror="alert(7)" alt="Inline png" />',
        ].join('\n'),
      },
      {
        id: 'ch-2',
        title: 'Verification Checklist',
        blocks: [
          { type: 'h1', text: 'Verification Checklist' },
          {
            type: 'p',
            text: 'Confirm every relative image is embedded as a safe data URI before printing.',
          },
        ],
      },
    ],
  })

  const copy = new Uint8Array(built.bytes.byteLength)
  copy.set(built.bytes)
  return new Blob([copy.buffer], { type: 'application/epub+zip' })
}

describe('epubToPdf', () => {
  it('builds A4 printable HTML with @page CSS, cover, TOC, embedded safe images, and zero XSS or external URLs', async () => {
    const epubBlob = buildSecurityTestEpub()
    const result = await buildPrintableHtmlFromEpub(epubBlob, {
      ...DEFAULT_PDF_EXPORT_OPTIONS,
      pageSize: 'A4',
      margins: 'wide',
      includeCover: true,
      includeToc: true,
      chapterPageBreaks: true,
    })

    expect(result.title).toBe('Print Security Handbook')
    expect(result.author).toBe('Sanctum Press')
    expect(result.chapterCount).toBe(2)
    expect(result.estimatedPages).toBeGreaterThanOrEqual(3)
    expect(result.inlinedImageCount).toBe(3) // cover + inline svg + inline png

    expect(result.html).toContain('size: A4;')
    expect(result.html).toContain('margin: 24mm 24mm 26mm 24mm;')
    expect(result.html).toContain('break-before: page;')
    expect(result.html).toContain('class="sanctum-print-cover"')
    expect(result.html).toContain('class="sanctum-print-toc"')
    expect(result.html).toContain("script-src 'none'")
    expect(result.html).toContain('data:image/png;base64,')
    expect(result.html).toContain('data:image/svg+xml;charset=utf-8,')

    // Zero executable markup or external network URLs
    expect(result.html).not.toMatch(/<script/i)
    expect(result.html).not.toMatch(/onerror=/i)
    expect(result.html).not.toMatch(/onclick=/i)
    expect(result.html).not.toMatch(/javascript:/i)
    expect(result.html).not.toContain('https://evil.example')

    // Decoded embedded SVG must also have no <script> or onclick
    const svgMatch = /data:image\/svg\+xml;charset=utf-8,([^"]+)/.exec(result.html)
    expect(svgMatch).not.toBeNull()
    const decodedSvg = decodeURIComponent(svgMatch?.[1] ?? '')
    expect(decodedSvg).not.toMatch(/<script/i)
    expect(decodedSvg).not.toMatch(/onclick=/i)
  })

  it('supports 6x9 trade paperback layout with optional cover, TOC, and chapter breaks disabled', async () => {
    const epubBlob = buildSecurityTestEpub()
    const result = await buildPrintableHtmlFromEpub(epubBlob, {
      ...DEFAULT_PDF_EXPORT_OPTIONS,
      pageSize: '6x9',
      margins: 'compact',
      includeCover: false,
      includeToc: false,
      chapterPageBreaks: false,
    })

    expect(result.html).toContain('size: 6in 9in;')
    expect(result.html).toContain('margin: 12mm 12mm 14mm 12mm;')
    expect(result.html).not.toContain('class="sanctum-print-cover"')
    expect(result.html).not.toContain('class="sanctum-print-toc"')
    expect(result.html).not.toContain('break-before: page;')
    expect(result.inlinedImageCount).toBe(2) // inline svg + inline png (no cover)
  })
})
