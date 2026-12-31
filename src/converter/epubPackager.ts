import { strToU8, zipSync, type Zippable } from 'fflate'
import type {
  ContentBlock,
  EpubBuildOptions,
  EpubBuildResult,
  EpubChapterInput,
} from './types'

const FORBIDDEN_ELEMENT_PATTERN =
  /<\s*(script|iframe|frame|frameset|object|embed|applet|base|form|style|link|meta)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>|<\s*(script|iframe|frame|frameset|object|embed|applet|base|form|style|link|meta)\b[^>]*\/?\s*>/gi

const EVENT_HANDLER_ATTR_PATTERN =
  /\s+on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi

const SRCDOC_ATTR_PATTERN =
  /\s+(?:srcdoc|formaction)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi

const UNSAFE_URL_ATTR_PATTERN =
  /\s+(href|src|xlink:href|poster|action)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi

const SANCTUM_EPUB_CSS = `
/* Sanctum minimal reflowable EPUB 3 stylesheet.
   No hardcoded black text or white backgrounds so dark/sepia/light themes adapt cleanly. */
body {
  margin: 0;
  padding: 0;
  line-height: 1.6;
}
h1, h2, h3, h4 {
  line-height: 1.28;
  margin-top: 1.4em;
  margin-bottom: 0.55em;
  page-break-after: avoid;
  break-after: avoid;
}
h1 { font-size: 1.65em; }
h2 { font-size: 1.32em; }
h3 { font-size: 1.12em; }
p {
  margin-top: 0;
  margin-bottom: 0.85em;
}
blockquote {
  margin: 1em 1.25em;
  padding-left: 0.9em;
  border-left: 2px solid currentColor;
  opacity: 0.9;
}
pre {
  white-space: pre-wrap;
  word-break: break-word;
  padding: 0.75em;
  border: 1px solid rgba(128, 128, 128, 0.35);
  border-radius: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.9em;
  overflow-x: auto;
}
code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.92em;
}
hr {
  border: 0;
  border-top: 1px solid rgba(128, 128, 128, 0.35);
  margin: 1.6em 0;
}
img, svg {
  max-width: 100%;
  height: auto;
}
table {
  border-collapse: collapse;
  width: 100%;
  margin: 1em 0;
}
th, td {
  border: 1px solid rgba(128, 128, 128, 0.35);
  padding: 0.4em 0.6em;
  text-align: left;
}
`.trim()

/**
 * Escapes XML special characters for text nodes and quoted attribute values.
 * Worker-safe (zero DOM dependency).
 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function stripControlsAndSpaces(value: string): string {
  let out = ''
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 0x20) {
      out += value[i]
    }
  }
  return out
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16) || 0),
    )
    .replace(/&#(\d+);?/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10) || 0),
    )
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '')
    .replace(/&newline;/gi, '')
}

/**
 * Worker-safe defense-in-depth sanitizer removing executable elements,
 * inline event handlers, and javascript:/vbscript: URLs from XHTML fragments.
 */
export function sanitizeXhtmlFragment(rawHtml: string): string {
  let cleaned = rawHtml
  let previous = ''
  // Loop until stable so nested tricks like <scr<script>ipt> cannot survive.
  while (cleaned !== previous) {
    previous = cleaned
    cleaned = cleaned.replace(FORBIDDEN_ELEMENT_PATTERN, '')
  }

  cleaned = cleaned.replace(EVENT_HANDLER_ATTR_PATTERN, '')
  cleaned = cleaned.replace(SRCDOC_ATTR_PATTERN, '')
  cleaned = cleaned.replace(
    UNSAFE_URL_ATTR_PATTERN,
    (fullMatch, _attrName: string, _rawVal: string, dq?: string, sq?: string, bare?: string) => {
      const value = dq ?? sq ?? bare ?? ''
      const normalized = stripControlsAndSpaces(
        decodeBasicEntities(value),
      ).toLowerCase()
      if (
        normalized.startsWith('javascript:') ||
        normalized.startsWith('vbscript:') ||
        normalized.startsWith('data:text/html')
      ) {
        return ''
      }
      return fullMatch
    },
  )

  return cleaned
}

function stripTagsForWordCount(markup: string): string {
  return markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function renderBlocksToXhtml(blocks: ContentBlock[]): string {
  const parts: string[] = []
  for (const block of blocks) {
    switch (block.type) {
      case 'h1':
      case 'h2':
      case 'h3':
      case 'p':
      case 'blockquote':
      case 'pre': {
        const text = block.text ?? ''
        if (text.trim().length > 0) {
          parts.push(`<${block.type}>${escapeXml(text)}</${block.type}>`)
        }
        break
      }
      case 'hr':
        parts.push('<hr />')
        break
      case 'html': {
        const safe = sanitizeXhtmlFragment(block.html ?? '').trim()
        if (safe.length > 0) {
          parts.push(safe)
        }
        break
      }
    }
  }
  return parts.join('\n')
}

function resolveChapterBody(chapter: EpubChapterInput): string {
  if (chapter.blocks && chapter.blocks.length > 0) {
    return renderBlocksToXhtml(chapter.blocks)
  }
  if (chapter.xhtmlBody) {
    return sanitizeXhtmlFragment(chapter.xhtmlBody)
  }
  return '<p></p>'
}

function buildChapterXhtml(
  title: string,
  language: string,
  bodyXhtml: string,
): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(language)}" lang="${escapeXml(language)}">
  <head>
    <meta charset="utf-8" />
    <title>${escapeXml(title)}</title>
    <link rel="stylesheet" type="text/css" href="../styles/sanctum-epub.css" />
  </head>
  <body>
${bodyXhtml}
  </body>
</html>`
}

function buildNavXhtml(
  bookTitle: string,
  language: string,
  entries: Array<{ title: string; href: string }>,
): string {
  const listItems = entries
    .map(
      (entry) =>
        `        <li><a href="${escapeXml(entry.href)}">${escapeXml(entry.title)}</a></li>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(language)}" lang="${escapeXml(language)}">
  <head>
    <meta charset="utf-8" />
    <title>${escapeXml(bookTitle)} — Table of Contents</title>
    <link rel="stylesheet" type="text/css" href="styles/sanctum-epub.css" />
  </head>
  <body>
    <nav epub:type="toc" id="toc">
      <h1>Contents</h1>
      <ol>
${listItems}
      </ol>
    </nav>
  </body>
</html>`
}

function slugifyFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  return `${slug || 'sanctum-book'}.epub`
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `urn:uuid:${crypto.randomUUID()}`
  }
  const stamp = Date.now().toString(16)
  const rand = Math.random().toString(16).slice(2, 14)
  return `urn:uuid:sanctum-${stamp}-${rand}`
}

/**
 * Packages chapters, optional images, Dublin Core metadata, and EPUB 3 navigation
 * into a spec-compliant EPUB 3 archive (mimetype first & uncompressed, level: 0).
 * Pure and Worker-safe (no window or document dependencies).
 */
export function buildEpub3(options: EpubBuildOptions): EpubBuildResult {
  const title = options.title.trim() || 'Untitled Book'
  const author = options.author.trim() || 'Unknown Author'
  const language = options.language?.trim() || 'en'
  const identifier = options.identifier?.trim() || generateUuid()
  const modified = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')

  const chapters: EpubChapterInput[] =
    options.chapters.length > 0
      ? options.chapters
      : [{ id: 'ch-1', title, blocks: [{ type: 'p', text: '(Empty document)' }] }]

  const containerXml = `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>`

  const manifestItems: string[] = [
    '    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />',
    '    <item id="css" href="styles/sanctum-epub.css" media-type="text/css" />',
  ]
  const spineItems: string[] = []
  const navEntries: Array<{ title: string; href: string }> = []

  // Keep mimetype as the very first entry and uncompressed (level: 0) per EPUB 3 OCF spec.
  const files: Zippable = {}
  files['mimetype'] = [strToU8('application/epub+zip'), { level: 0 }]
  files['META-INF/container.xml'] = [strToU8(containerXml), { level: 6 }]
  files['OEBPS/styles/sanctum-epub.css'] = [strToU8(SANCTUM_EPUB_CSS), { level: 6 }]

  let totalWords = 0

  for (let i = 0; i < chapters.length; i += 1) {
    const ch = chapters[i]
    const num = String(i + 1).padStart(3, '0')
    const itemId = `chapter-${num}`
    const href = `chapters/${itemId}.xhtml`
    const chTitle = ch.title.trim() || `Chapter ${i + 1}`
    const bodyXhtml = resolveChapterBody(ch)

    const plain = stripTagsForWordCount(bodyXhtml)
    if (plain) {
      totalWords += plain.split(/\s+/).length
    }

    const xhtml = buildChapterXhtml(chTitle, language, bodyXhtml)
    files[`OEBPS/${href}`] = [strToU8(xhtml), { level: 6 }]
    manifestItems.push(
      `    <item id="${itemId}" href="${href}" media-type="application/xhtml+xml" />`,
    )
    spineItems.push(`    <itemref idref="${itemId}" />`)
    navEntries.push({ title: chTitle, href })
  }

  for (const img of options.images ?? []) {
    const safeFile = img.filename.replace(/[^a-zA-Z0-9._-]/g, '_')
    const safeId = img.id.replace(/[^a-zA-Z0-9_-]/g, '_')
    const isCover = options.coverImageId === img.id
    const props = isCover ? ' properties="cover-image"' : ''
    files[`OEBPS/images/${safeFile}`] = [img.data, { level: 0 }]
    manifestItems.push(
      `    <item id="img-${safeId}" href="images/${escapeXml(safeFile)}" media-type="${escapeXml(img.mediaType)}"${props} />`,
    )
  }

  const navXhtml = buildNavXhtml(title, language, navEntries)
  files['OEBPS/nav.xhtml'] = [strToU8(navXhtml), { level: 6 }]

  const descriptionMeta = options.description?.trim()
    ? `\n    <dc:description>${escapeXml(options.description.trim())}</dc:description>`
    : ''

  const contentOpf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="${escapeXml(language)}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${escapeXml(identifier)}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:language>${escapeXml(language)}</dc:language>${descriptionMeta}
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
${manifestItems.join('\n')}
  </manifest>
  <spine>
${spineItems.join('\n')}
  </spine>
</package>`

  files['OEBPS/content.opf'] = [strToU8(contentOpf), { level: 6 }]

  const bytes = zipSync(files)
  return {
    bytes,
    fileName: slugifyFileName(title),
    chapterCount: chapters.length,
    wordCount: totalWords,
  }
}
