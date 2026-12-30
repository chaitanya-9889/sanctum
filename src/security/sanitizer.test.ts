import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  computeSha256,
  detectDrm,
  sanitizeBookDocumentMarkup,
  sanitizeHtml,
  sanitizeText,
} from './sanitizer'

function createZipFile(
  entries: Record<string, string>,
  fileName = 'sample.epub',
): File {
  const packed: Record<string, Uint8Array> = {}
  for (const [path, content] of Object.entries(entries)) {
    packed[path] = strToU8(content)
  }
  const zipped = zipSync(packed)
  const copy = new Uint8Array(zipped.byteLength)
  copy.set(zipped)
  return new File([copy.buffer], fileName, { type: 'application/epub+zip' })
}

describe('sanitizeText', () => {
  it('strips HTML tags while preserving plain text characters like ampersands', () => {
    const input = '  <b>Applied Cryptography & Network Security</b>\n<script>alert(1)</script>  '
    expect(sanitizeText(input)).toBe('Applied Cryptography & Network Security')
  })

  it('returns an empty string for nullish or empty inputs', () => {
    expect(sanitizeText('')).toBe('')
    expect(sanitizeText(null)).toBe('')
    expect(sanitizeText(undefined)).toBe('')
  })
})

describe('sanitizeHtml', () => {
  it('strips script tags, inline event handlers, and javascript URLs while keeping safe tags', () => {
    const dirty =
      '<p>Read <strong>chapter 1</strong> <img src="x" onerror="alert(1)" /> ' +
      '<a href="javascript:alert(2)" onclick="evil()">bad</a> ' +
      '<a href="https://example.com" onload="evil()">good</a></p>' +
      '<script>window.pwned = true</script>'

    const clean = sanitizeHtml(dirty)
    expect(clean).toContain('<strong>chapter 1</strong>')
    expect(clean).toContain('https://example.com')
    expect(clean).not.toMatch(/<script/i)
    expect(clean).not.toMatch(/onerror/i)
    expect(clean).not.toMatch(/onclick/i)
    expect(clean).not.toMatch(/onload/i)
    expect(clean).not.toMatch(/javascript:/i)
  })
})

describe('sanitizeBookDocumentMarkup', () => {
  it('strips executable elements, event handlers, javascript URLs, and injects strict CSP meta', () => {
    const xhtml = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head>
    <meta http-equiv="Content-Security-Policy" content="script-src 'unsafe-inline'" />
    <meta http-equiv="refresh" content="0;url=https://evil.example" />
    <title>Ch 1</title>
  </head>
  <body onload="evil()">
    <script>alert('xss')</script>
    <iframe src="https://evil.example"></iframe>
    <p onclick="steal()">Hello <a href="Java\tScript:alert(1)">Link</a></p>
  </body>
</html>`

    const sanitized = sanitizeBookDocumentMarkup(xhtml, 'application/xhtml+xml')
    expect(sanitized).toContain('http-equiv="Content-Security-Policy"')
    expect(sanitized).toContain("script-src 'none'")
    expect(sanitized).not.toContain('unsafe-inline\'"')
    expect(sanitized).not.toMatch(/http-equiv="refresh"/i)
    expect(sanitized).not.toMatch(/<script/i)
    expect(sanitized).not.toMatch(/<iframe/i)
    expect(sanitized).not.toMatch(/onload=/i)
    expect(sanitized).not.toMatch(/onclick=/i)
    expect(sanitized).not.toMatch(/javascript:/i)
    expect(sanitized).toContain('Hello')
  })
})

describe('computeSha256', () => {
  it('matches known SHA-256 test vectors', async () => {
    const emptyBuf = new ArrayBuffer(0)
    expect(await computeSha256(emptyBuf)).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    )

    const abcBytes = strToU8('abc')
    const abcBuf = abcBytes.buffer.slice(
      abcBytes.byteOffset,
      abcBytes.byteOffset + abcBytes.byteLength,
    )
    expect(await computeSha256(abcBuf)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })
})

describe('detectDrm', () => {
  it('returns false for a clean EPUB without encryption.xml or rights.xml', async () => {
    const epub = createZipFile({
      mimetype: 'application/epub+zip',
      'META-INF/container.xml': '<container version="1.0" />',
      'OEBPS/chapter1.xhtml': '<html><body>Hello</body></html>',
    })
    expect(await detectDrm(epub)).toBe(false)
  })

  it('returns false when encryption.xml contains only standard IDPF/Adobe font obfuscation', async () => {
    const encryptionXml = `<?xml version="1.0" encoding="UTF-8"?>
<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"
            xmlns:enc="http://www.w3.org/2001/04/xmlenc#">
  <enc:EncryptedData>
    <enc:EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/>
    <enc:CipherData><enc:CipherReference URI="OEBPS/fonts/a.otf"/></enc:CipherData>
  </enc:EncryptedData>
  <enc:EncryptedData>
    <enc:EncryptionMethod Algorithm="http://ns.adobe.com/pdf/enc#RC"/>
    <enc:CipherData><enc:CipherReference URI="OEBPS/fonts/b.ttf"/></enc:CipherData>
  </enc:EncryptedData>
</encryption>`

    const epub = createZipFile({
      mimetype: 'application/epub+zip',
      'META-INF/encryption.xml': encryptionXml,
      'OEBPS/chapter1.xhtml': '<html><body>Hello</body></html>',
    })
    expect(await detectDrm(epub)).toBe(false)
  })

  it('returns true when encryption.xml encrypts a content resource', async () => {
    const encryptionXml = `<?xml version="1.0" encoding="UTF-8"?>
<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"
            xmlns:enc="http://www.w3.org/2001/04/xmlenc#">
  <enc:EncryptedData>
    <enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/>
    <enc:CipherData><enc:CipherReference URI="OEBPS/chapter1.xhtml"/></enc:CipherData>
  </enc:EncryptedData>
</encryption>`

    const epub = createZipFile({
      mimetype: 'application/epub+zip',
      'META-INF/encryption.xml': encryptionXml,
    })
    expect(await detectDrm(epub)).toBe(true)
  })

  it('returns true when META-INF/rights.xml is present', async () => {
    const epub = createZipFile({
      mimetype: 'application/epub+zip',
      'META-INF/rights.xml': '<rights />',
    })
    expect(await detectDrm(epub)).toBe(true)
  })

  it('fails closed and returns true for malformed META-INF/encryption.xml', async () => {
    const epub = createZipFile({
      mimetype: 'application/epub+zip',
      'META-INF/encryption.xml': '<encryption><enc:EncryptedData><unclosed>',
    })
    expect(await detectDrm(epub)).toBe(true)
  })
})
