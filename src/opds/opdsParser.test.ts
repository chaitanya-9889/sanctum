import { describe, expect, it } from 'vitest'
import {
  parseCatalogResponse,
  parseGutendexJson,
  parseOpds1Xml,
  parseOpds2Json,
  validateCatalogUrl,
} from './opdsParser'

describe('opdsParser', () => {
  describe('validateCatalogUrl', () => {
    it('allows https:// and loopback http:// URLs', () => {
      expect(validateCatalogUrl('https://gutendex.com/books/')).toBe(
        'https://gutendex.com/books/',
      )
      expect(validateCatalogUrl('http://localhost:8080/opds')).toBe(
        'http://localhost:8080/opds',
      )
      expect(validateCatalogUrl('http://127.0.0.1:8083/opds')).toBe(
        'http://127.0.0.1:8083/opds',
      )
    })

    it('rejects javascript:, data:, file:, and insecure remote http:// URLs', () => {
      expect(() => validateCatalogUrl('javascript:alert(1)')).toThrow()
      expect(() => validateCatalogUrl('data:text/html,<script>x</script>')).toThrow()
      expect(() => validateCatalogUrl('file:///etc/passwd')).toThrow()
      expect(() => validateCatalogUrl('http://example.com/opds')).toThrow()
      expect(() => validateCatalogUrl('')).toThrow()
    })
  })

  it('parses OPDS 1.2 Atom XML with acquisition, navigation, pagination, and XSS sanitization', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>Public Vault &lt;script&gt;alert(1)&lt;/script&gt;</title>
        <link rel="next" href="/opds?page=2" type="application/atom+xml" />
        <link rel="search" href="/opds/search?q={searchTerms}" type="application/atom+xml" />
        <entry>
          <id>urn:book:1</id>
          <title>Applied Cryptography &lt;img src=x onerror=alert(2)&gt;</title>
          <author><name>Bruce Schneier</name></author>
          <summary type="html">&lt;b&gt;Essential&lt;/b&gt; security text &lt;script&gt;evil()&lt;/script&gt;</summary>
          <category term="cyber" label="Cybersecurity" />
          <link rel="http://opds-spec.org/acquisition" type="application/epub+zip" href="/books/crypto.epub" />
          <link rel="http://opds-spec.org/acquisition" type="application/epub+zip" href="javascript:alert(3)" />
          <link rel="http://opds-spec.org/image/thumbnail" type="image/jpeg" href="/covers/crypto.jpg" />
        </entry>
        <entry>
          <id>urn:nav:1</id>
          <title>New Releases</title>
          <link rel="subsection" type="application/atom+xml;profile=opds-catalog" href="/opds/new" />
        </entry>
      </feed>`

    const page = parseOpds1Xml(xml, 'https://catalog.example/opds')
    expect(page.title).toBe('Public Vault')
    expect(page.title).not.toContain('<script')
    expect(page.nextUrl).toBe('https://catalog.example/opds?page=2')
    expect(page.searchTemplate).toBe(
      'https://catalog.example/opds/search?q={searchTerms}',
    )
    expect(page.navigation).toHaveLength(1)
    expect(page.navigation[0]).toMatchObject({
      title: 'New Releases',
      href: 'https://catalog.example/opds/new',
    })
    expect(page.entries).toHaveLength(1)
    const entry = page.entries[0]
    expect(entry.title).toBe('Applied Cryptography')
    expect(entry.summary).toBe('Essential security text')
    expect(entry.authors).toEqual(['Bruce Schneier'])
    expect(entry.categories).toEqual(['Cybersecurity'])
    expect(entry.acquisitionLinks).toHaveLength(1)
    expect(entry.acquisitionLinks[0].href).toBe(
      'https://catalog.example/books/crypto.epub',
    )
    expect(entry.thumbnailUrl).toBe('https://catalog.example/covers/crypto.jpg')
  })

  it('parses OPDS 2.0 JSON publications and sanitizes metadata', () => {
    const json = {
      metadata: { title: 'OPDS 2 <script>x</script>', numberOfItems: 1 },
      navigation: [{ title: 'Science', href: '/science.json' }],
      publications: [
        {
          metadata: {
            identifier: 'pub-1',
            title: 'Statistical Inference',
            author: [{ name: 'Jane Doe' }],
            description: '<b>Rigorous</b> methods',
            language: 'en',
          },
          links: [
            {
              rel: 'http://opds-spec.org/acquisition/open-access',
              href: '/files/stats.epub',
              type: 'application/epub+zip',
            },
            {
              rel: 'http://opds-spec.org/acquisition',
              href: 'http://insecure.example/evil.epub',
              type: 'application/epub+zip',
            },
          ],
          images: [{ href: '/img/stats.jpg', type: 'image/jpeg' }],
        },
      ],
    }

    const feed = parseOpds2Json(json, 'https://opds2.example/feed.json')
    expect(feed.title).toBe('OPDS 2')
    expect(feed.totalResults).toBe(1)
    expect(feed.navigation[0].href).toBe('https://opds2.example/science.json')
    expect(feed.entries).toHaveLength(1)
    expect(feed.entries[0].acquisitionLinks).toHaveLength(1)
    expect(feed.entries[0].summary).toBe('Rigorous methods')
  })

  it('parses Gutendex JSON responses and auto-detects via parseCatalogResponse', () => {
    const payload = {
      count: 42,
      next: 'https://gutendex.com/books/?page=2',
      previous: null,
      results: [
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane' }],
          summaries: ['A classic novel <script>bad()</script>'],
          subjects: ['England -- Fiction'],
          bookshelves: ['Best Books Ever Listings'],
          languages: ['en'],
          formats: {
            'application/epub+zip': 'https://www.gutenberg.org/ebooks/1342.epub.images',
            'image/jpeg': 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
          },
        },
      ],
    }

    const direct = parseGutendexJson(payload, 'https://gutendex.com/books/')
    const detected = parseCatalogResponse(
      JSON.stringify(payload),
      'application/json',
      'https://gutendex.com/books/',
      'gutendex',
    )
    expect(direct.entries).toHaveLength(1)
    expect(detected.entries[0]).toMatchObject({
      id: 'gutendex-1342',
      title: 'Pride and Prejudice',
      authors: ['Austen, Jane'],
      summary: 'A classic novel',
    })
    expect(detected.nextUrl).toBe('https://gutendex.com/books/?page=2')
  })
})
