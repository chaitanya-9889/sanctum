import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  detectImageMimeFromBytes,
  encodeCoverAssetToDataUrl,
  extractEpubCoverFallback,
  findEpubCoverAsset,
} from './coverExtractor'

function makeFakeJpeg(sizeBytes = 5000): Uint8Array {
  const bytes = new Uint8Array(sizeBytes)
  bytes[0] = 0xff
  bytes[1] = 0xd8
  bytes[2] = 0xff
  bytes[3] = 0xe0
  bytes[sizeBytes - 2] = 0xff
  bytes[sizeBytes - 1] = 0xd9
  return bytes
}

function makeContainerXml(opfPath = 'OEBPS/content.opf'): Uint8Array {
  return strToU8(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="${opfPath}" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>`)
}

describe('coverExtractor', () => {
  it('resolves EPUB 2 <meta name="cover"> pointing to an href instead of manifest id (reversed attr order)', () => {
    const coverBytes = makeFakeJpeg(4800)
    const zip = zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': makeContainerXml('OEBPS/content.opf'),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Legacy Cover Meta</dc:title>
    <meta content="images/jacket_art.jpg" name="cover" />
  </metadata>
  <manifest>
    <item id="art-001" href="images/jacket_art.jpg" media-type="image/jpeg" />
    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml" />
  </manifest>
  <spine>
    <itemref idref="ch1" />
  </spine>
</package>`),
      'OEBPS/images/jacket_art.jpg': coverBytes,
      'OEBPS/text/ch1.xhtml': strToU8('<html><body><p>Hello world</p></body></html>'),
    })

    const asset = findEpubCoverAsset(zip)
    expect(asset).not.toBeNull()
    expect(asset?.path).toBe('OEBPS/images/jacket_art.jpg')
    expect(asset?.mimeType).toBe('image/jpeg')
    expect(asset?.bytes.byteLength).toBe(4800)
  })

  it('extracts Calibre/Doubleday-style SVG <image xlink:href> from titlepage.xhtml via <guide> or first spine item', () => {
    const coverBytes = makeFakeJpeg(5200)
    const zip = zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': makeContainerXml('OEBPS/package.opf'),
      'OEBPS/package.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>SVG Wrapped Cover</dc:title>
  </metadata>
  <manifest>
    <item id="tp" href="text/titlepage.xhtml" media-type="application/xhtml+xml" />
    <item id="img1" href="images/cover.jpg" media-type="image/jpeg" />
    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml" />
  </manifest>
  <spine>
    <itemref idref="tp" />
    <itemref idref="ch1" />
  </spine>
  <guide>
    <reference type="cover" title="Cover" href="text/titlepage.xhtml" />
  </guide>
</package>`),
      'OEBPS/text/titlepage.xhtml': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <body>
    <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 600 900">
      <image width="600" height="900" xlink:href="../images/cover.jpg" />
    </svg>
  </body>
</html>`),
      'OEBPS/images/cover.jpg': coverBytes,
      'OEBPS/text/ch1.xhtml': strToU8('<html><body><p>Body text</p></body></html>'),
    })

    const asset = findEpubCoverAsset(zip)
    expect(asset).not.toBeNull()
    expect(asset?.path).toBe('OEBPS/images/cover.jpg')
    expect(asset?.bytes.byteLength).toBe(5200)
  })

  it('handles URL-encoded and case-insensitive ZIP paths cleanly', () => {
    const coverBytes = makeFakeJpeg(4600)
    const zip = zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': makeContainerXml('OEBPS/content.opf'),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Encoded Path Test</dc:title>
  </metadata>
  <manifest>
    <item id="cov" href="images/my%20cover.jpg" media-type="image/jpeg" properties="cover-image" />
  </manifest>
  <spine />
</package>`),
      'OEBPS/Images/My Cover.JPG': coverBytes,
    })

    const asset = findEpubCoverAsset(zip)
    expect(asset).not.toBeNull()
    expect(asset?.path).toBe('OEBPS/Images/My Cover.JPG')
    expect(asset?.mimeType).toBe('image/jpeg')
  })

  it('falls back to filename heuristic preferring raster images >= 4 KB when OPF omits cover', async () => {
    const tinyIcon = makeFakeJpeg(800)
    const realCover = makeFakeJpeg(6400)
    const zip = zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': makeContainerXml('OEBPS/content.opf'),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Heuristic Cover Book</dc:title>
  </metadata>
  <manifest>
    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml" />
  </manifest>
  <spine>
    <itemref idref="ch1" />
  </spine>
</package>`),
      'OEBPS/Images/cover_icon.jpeg': tinyIcon,
      'OEBPS/Images/cover_fmt.jpeg': realCover,
      'OEBPS/text/ch1.xhtml': strToU8('<html><body><p>Chapter 1 text</p></body></html>'),
    })

    const asset = findEpubCoverAsset(zip)
    expect(asset).not.toBeNull()
    expect(asset?.path).toBe('OEBPS/Images/cover_fmt.jpeg')
    expect(asset?.bytes.byteLength).toBe(6400)

    const dataUrl = await extractEpubCoverFallback(zip)
    expect(dataUrl).toMatch(/^data:image\/jpeg;base64,/)
  })

  it('parses namespace-prefixed OPF (<opf:meta name="cover"> + <opf:item>)', () => {
    const coverBytes = makeFakeJpeg(4900)
    const zip = zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': makeContainerXml('OEBPS/content.opf'),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<opf:package xmlns:opf="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="uid">
  <opf:metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Namespaced OPF</dc:title>
    <opf:meta name="cover" content="cover-id" />
  </opf:metadata>
  <opf:manifest>
    <opf:item id="cover-id" href="images/front_art.jpg" media-type="image/jpeg" />
    <opf:item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml" />
  </opf:manifest>
  <opf:spine>
    <opf:itemref idref="ch1" />
  </opf:spine>
</opf:package>`),
      'OEBPS/images/front_art.jpg': coverBytes,
      'OEBPS/text/ch1.xhtml': strToU8('<html><body><p>Hello</p></body></html>'),
    })

    const asset = findEpubCoverAsset(zip)
    expect(asset).not.toBeNull()
    expect(asset?.path).toBe('OEBPS/images/front_art.jpg')
    expect(asset?.mimeType).toBe('image/jpeg')
  })

  it('matches Random House/Doubleday cvi and ISBN-13 cover filenames', () => {
    const cviBytes = makeFakeJpeg(5600)
    const cviZip = zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': makeContainerXml('OEBPS/content.opf'),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Doubleday Novel</dc:title></metadata>
  <manifest>
    <item id="art" href="images/DanB_9780385537858_epub_cvi_r1.jpg" media-type="image/jpeg" />
  </manifest>
  <spine />
</package>`),
      'OEBPS/images/DanB_9780385537858_epub_cvi_r1.jpg': cviBytes,
    })

    expect(findEpubCoverAsset(cviZip)?.path).toBe(
      'OEBPS/images/DanB_9780385537858_epub_cvi_r1.jpg',
    )

    const isbnBytes = makeFakeJpeg(5800)
    const isbnZip = zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': makeContainerXml('OEBPS/content.opf'),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>ISBN Cover</dc:title></metadata>
  <manifest>
    <item id="i1" href="images/9780385504201.jpg" media-type="image/jpeg" />
  </manifest>
  <spine />
</package>`),
      'OEBPS/images/9780385504201.jpg': isbnBytes,
    })

    expect(findEpubCoverAsset(isbnZip)?.path).toBe('OEBPS/images/9780385504201.jpg')
  })

  it('extracts SVG cover image from malformed XHTML containing &nbsp;', () => {
    const coverBytes = makeFakeJpeg(5100)
    const zip = zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': makeContainerXml('OEBPS/content.opf'),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Malformed Cover XHTML</dc:title></metadata>
  <manifest>
    <item id="cov" href="text/cover.xhtml" media-type="application/xhtml+xml" />
    <item id="img" href="images/novel_art.jpg" media-type="image/jpeg" />
  </manifest>
  <spine>
    <itemref idref="cov" />
  </spine>
</package>`),
      'OEBPS/text/cover.xhtml': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<html>
  <body>
    <p>&nbsp;</p>
    <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
      <image width="600" height="900" xlink:href="../images/novel_art.jpg" />
    </svg>
  </body>
</html>`),
      'OEBPS/images/novel_art.jpg': coverBytes,
    })

    const asset = findEpubCoverAsset(zip)
    expect(asset).not.toBeNull()
    expect(asset?.path).toBe('OEBPS/images/novel_art.jpg')
  })

  it('detects true JPEG MIME type from magic bytes even when mislabeled in manifest', async () => {
    const jpegBytes = makeFakeJpeg(4500)
    expect(detectImageMimeFromBytes(jpegBytes)).toBe('image/jpeg')

    const zip = zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': makeContainerXml('OEBPS/content.opf'),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Mislabeled Cover</dc:title></metadata>
  <manifest>
    <item id="c" href="images/cover.png" media-type="image/png" properties="cover-image" />
  </manifest>
  <spine />
</package>`),
      'OEBPS/images/cover.png': jpegBytes,
    })

    const asset = findEpubCoverAsset(zip)
    expect(asset).not.toBeNull()
    expect(asset?.mimeType).toBe('image/jpeg')

    const encoded = await encodeCoverAssetToDataUrl(asset!)
    expect(encoded).toMatch(/^data:image\/jpeg;base64,/)
  })
})
