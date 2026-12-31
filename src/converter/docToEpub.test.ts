import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { convertDocumentToEpub } from './docToEpub'

function assertValidXml(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  expect(doc.querySelector('parsererror')).toBeNull()
  return doc
}

describe('docToEpub', () => {
  it('converts Markdown to valid EPUB 3 while splitting chapters and stripping XSS payloads', async () => {
    const markdown = [
      '# Threat Modeling',
      '',
      'Start with **assets** and trust boundaries.<br>',
      '',
      '<script>alert("xss")</script>',
      '',
      '<img src="diagram.png" onerror="alert(1)" alt="Diagram" />',
      '',
      '[Click me](javascript:alert(2))',
      '',
      '<a href="javascript:alert(3)">Raw link</a>',
      '',
      '## Attack Surface',
      '',
      'Map every network interface and parser boundary.',
    ].join('\n')

    const mdFile = new File([markdown], 'threat-modeling.md', {
      type: 'text/markdown',
    })

    const result = await convertDocumentToEpub(
      mdFile,
      'Threat Modeling <Draft>',
      'Sec Team',
    )

    expect(result.chapterCount).toBe(2)
    expect(result.file.name).toMatch(/\.epub$/)
    expect(result.blob.type).toBe('application/epub+zip')

    const entries = unzipSync(result.bytes)
    expect(strFromU8(entries['mimetype'])).toBe('application/epub+zip')
    assertValidXml(strFromU8(entries['OEBPS/content.opf']))
    assertValidXml(strFromU8(entries['OEBPS/nav.xhtml']))

    const ch1 = strFromU8(entries['OEBPS/chapters/chapter-001.xhtml'])
    const ch2 = strFromU8(entries['OEBPS/chapters/chapter-002.xhtml'])
    assertValidXml(ch1)
    assertValidXml(ch2)

    expect(ch1).toContain('<strong>assets</strong>')
    expect(ch1).not.toMatch(/<script/i)
    expect(ch1).not.toMatch(/onerror=/i)
    expect(ch1).not.toMatch(/javascript:/i)
    expect(ch2).toContain('Attack Surface')
  })

  it('converts plain text files with chapter detection and paragraph reconstruction', async () => {
    const text = [
      'Chapter 1: Foundations',
      '',
      'Every distributed system faces partial failures and latency spikes.',
      '',
      'Redundancy and strict timeouts help contain cascading outages.',
      '',
      'Chapter 2: Observability',
      '',
      'Structured logs, metrics, and traces reveal anomalous behavior.',
    ].join('\n')

    const txtFile = new File([text], 'systems-notes.txt', {
      type: 'text/plain',
    })

    const result = await convertDocumentToEpub(
      txtFile,
      'Systems Notes',
      'Engineering',
    )

    expect(result.chapterCount).toBe(2)
    const entries = unzipSync(result.bytes)
    assertValidXml(strFromU8(entries['OEBPS/content.opf']))
    const ch1 = strFromU8(entries['OEBPS/chapters/chapter-001.xhtml'])
    const ch2 = strFromU8(entries['OEBPS/chapters/chapter-002.xhtml'])
    assertValidXml(ch1)
    assertValidXml(ch2)
    expect(ch1).toContain('<h1>Chapter 1: Foundations</h1>')
    expect(ch1).toContain('partial failures and latency spikes')
    expect(ch2).toContain('<h1>Chapter 2: Observability</h1>')
  })
})
