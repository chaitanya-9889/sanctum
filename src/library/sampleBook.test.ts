import { unzipSync, strFromU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { createSampleBookFile } from './sampleBook'

describe('sampleBook', () => {
  it('generates a valid offline EPUB 3 archive with uncompressed mimetype first', async () => {
    const file = createSampleBookFile()
    expect(file.name).toBe('sanctum-quick-tour.epub')
    expect(file.type).toBe('application/epub+zip')
    expect(file.size).toBeGreaterThan(500)

    const bytes = new Uint8Array(await file.arrayBuffer())
    // ZIP local file header filename starts at offset 30; verify "mimetype" is first entry.
    const firstNameLen = bytes[26] | (bytes[27] << 8)
    const firstCompression = bytes[8] | (bytes[9] << 8)
    const firstEntryName = strFromU8(bytes.subarray(30, 30 + firstNameLen))
    expect(firstEntryName).toBe('mimetype')
    expect(firstCompression).toBe(0)

    const unzipped = unzipSync(bytes)
    expect(strFromU8(unzipped['mimetype'])).toBe('application/epub+zip')
    expect(unzipped['META-INF/container.xml']).toBeDefined()
    expect(unzipped['OEBPS/content.opf']).toBeDefined()
    expect(unzipped['OEBPS/nav.xhtml']).toBeDefined()

    const ch1 = strFromU8(unzipped['OEBPS/chapters/chapter-001.xhtml'])
    const ch2 = strFromU8(unzipped['OEBPS/chapters/chapter-002.xhtml'])
    expect(ch1).toContain('epub:type="noteref"')
    expect(ch1).toContain('id="fn-offline"')
    expect(ch2).toContain('<svg')
    expect(ch2).toContain('Sanctum Zero-Trust Offline Pipeline')
  })
})
