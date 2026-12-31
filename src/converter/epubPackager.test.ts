import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  buildEpub3,
  escapeXml,
  sanitizeXhtmlFragment,
} from './epubPackager'

function parseXml(xml: string): Document {
  const parser = new DOMParser()
  return parser.parseFromString(xml, 'application/xml')
}

describe('epubPackager', () => {
  it('writes mimetype as the first uncompressed entry per EPUB 3 OCF spec', () => {
    const result = buildEpub3({
      title: 'Zero Trust Field Guide',
      author: 'Sanctum Labs',
      chapters: [
        {
          id: 'ch-1',
          title: 'Introduction',
          blocks: [{ type: 'p', text: 'Assume breach and verify explicitly.' }],
        },
      ],
    })

    const view = new DataView(
      result.bytes.buffer,
      result.bytes.byteOffset,
      result.bytes.byteLength,
    )

    // Local file header signature: PK\x03\x04 (0x04034b50 little-endian)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    // Compression method at offset 8 MUST be 0 (STORE / uncompressed)
    expect(view.getUint16(8, true)).toBe(0)

    const fileNameLen = view.getUint16(26, true)
    const extraLen = view.getUint16(28, true)
    const firstFileName = strFromU8(result.bytes.slice(30, 30 + fileNameLen))
    expect(firstFileName).toBe('mimetype')

    const uncompressedSize = view.getUint32(22, true)
    const dataOffset = 30 + fileNameLen + extraLen
    const mimetypePayload = strFromU8(
      result.bytes.slice(dataOffset, dataOffset + uncompressedSize),
    )
    expect(mimetypePayload).toBe('application/epub+zip')
  })

  it('produces valid XML container, OPF 3.0 manifest, navigation, stylesheet, and chapters', () => {
    const result = buildEpub3({
      title: 'Crypto & Probability <101>',
      author: 'Ada "Lovelace" & Team',
      description: 'Notes on P(A|B) < 1',
      language: 'en',
      chapters: [
        {
          id: 'ch-1',
          title: 'Bayes & Entropy',
          blocks: [
            { type: 'h1', text: 'Bayes & Entropy' },
            { type: 'p', text: 'If x < y & y > z, then "truth" holds.' },
            { type: 'blockquote', text: "Shannon's measure of surprise." },
            { type: 'pre', text: 'if (a < b && c > d) return true;' },
            { type: 'hr' },
          ],
        },
        {
          id: 'ch-2',
          title: 'Second Chapter',
          blocks: [{ type: 'p', text: 'Closing thoughts on threat modeling.' }],
        },
      ],
    })

    expect(result.chapterCount).toBe(2)
    expect(result.wordCount).toBeGreaterThan(15)
    expect(result.fileName).toBe('crypto-probability-101.epub')

    const entries = unzipSync(result.bytes)
    expect(strFromU8(entries['mimetype'])).toBe('application/epub+zip')
    expect(entries['META-INF/container.xml']).toBeDefined()
    expect(entries['OEBPS/content.opf']).toBeDefined()
    expect(entries['OEBPS/nav.xhtml']).toBeDefined()
    expect(entries['OEBPS/styles/sanctum-epub.css']).toBeDefined()
    expect(entries['OEBPS/chapters/chapter-001.xhtml']).toBeDefined()
    expect(entries['OEBPS/chapters/chapter-002.xhtml']).toBeDefined()

    const xmlPaths = [
      'META-INF/container.xml',
      'OEBPS/content.opf',
      'OEBPS/nav.xhtml',
      'OEBPS/chapters/chapter-001.xhtml',
      'OEBPS/chapters/chapter-002.xhtml',
    ]
    for (const path of xmlPaths) {
      const doc = parseXml(strFromU8(entries[path]))
      expect(doc.querySelector('parsererror')).toBeNull()
    }

    const opfXml = strFromU8(entries['OEBPS/content.opf'])
    expect(opfXml).toContain('version="3.0"')
    expect(opfXml).toContain('properties="nav"')
    expect(opfXml).toContain('Crypto &amp; Probability &lt;101&gt;')
    expect(opfXml).toContain('Ada &quot;Lovelace&quot; &amp; Team')

    const navXml = strFromU8(entries['OEBPS/nav.xhtml'])
    expect(navXml).toContain('epub:type="toc"')
    expect(navXml).toContain('chapters/chapter-001.xhtml')
    expect(navXml).toContain('chapters/chapter-002.xhtml')

    const ch1Xml = strFromU8(entries['OEBPS/chapters/chapter-001.xhtml'])
    expect(ch1Xml).toContain('If x &lt; y &amp; y &gt; z, then &quot;truth&quot; holds.')
    expect(ch1Xml).toContain('Shannon&#39;s measure of surprise.')
    expect(ch1Xml).toContain('<hr />')

    const css = strFromU8(entries['OEBPS/styles/sanctum-epub.css'])
    expect(css).not.toMatch(/color\s*:\s*(black|#000)/i)
    expect(css).not.toMatch(/background(?:-color)?\s*:\s*(white|#fff)/i)
  })

  it('escapes XML special characters and strips executable HTML payloads', () => {
    expect(escapeXml(`<a href="x">&'test'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;test&#39;&lt;/a&gt;',
    )

    const dirty =
      '<p onclick="alert(1)">Hello</p>' +
      '<scr<script>ipt>alert(2)</scr</script>ipt>' +
      '<script>evil()</script>' +
      '<iframe src="https://evil.example"></iframe>' +
      '<a href="javascript:alert(3)">Bad</a>' +
      '<a href="&#x6a;avascript:alert(4)">Encoded</a>' +
      '<img src="ok.png" onerror="alert(5)" />' +
      '<p>Safe end</p>'

    const cleaned = sanitizeXhtmlFragment(dirty)
    expect(cleaned).not.toMatch(/<script/i)
    expect(cleaned).not.toMatch(/<iframe/i)
    expect(cleaned).not.toMatch(/onclick=/i)
    expect(cleaned).not.toMatch(/onerror=/i)
    expect(cleaned).not.toMatch(/javascript:/i)
    expect(cleaned).toContain('<p>Hello</p>')
    expect(cleaned).toContain('<p>Safe end</p>')

    const built = buildEpub3({
      title: 'Sanitization Test',
      author: 'Tester',
      chapters: [{ id: 'ch-1', title: 'One', xhtmlBody: dirty }],
    })
    const entries = unzipSync(built.bytes)
    const ch1 = strFromU8(entries['OEBPS/chapters/chapter-001.xhtml'])
    expect(ch1).not.toMatch(/<script/i)
    expect(ch1).not.toMatch(/<iframe/i)
    expect(ch1).not.toMatch(/onerror=/i)
    expect(ch1).not.toMatch(/javascript:/i)
  })

  it('supports optional image assets and cover-image manifest properties', () => {
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
    const built = buildEpub3({
      title: 'Cover Test',
      author: 'Author',
      coverImageId: 'cover',
      images: [
        {
          id: 'cover',
          filename: 'cover.png',
          mediaType: 'image/png',
          data: fakePng,
        },
      ],
      chapters: [{ id: 'c1', title: 'Start', blocks: [{ type: 'p', text: 'Hi' }] }],
    })

    const entries = unzipSync(built.bytes)
    expect(entries['OEBPS/images/cover.png']).toEqual(fakePng)
    const opf = strFromU8(entries['OEBPS/content.opf'])
    expect(opf).toContain('properties="cover-image"')
    expect(opf).toContain('href="images/cover.png"')
  })
})
