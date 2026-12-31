import { strFromU8, unzipSync } from 'fflate'
import {
  sanitizeBookDocumentMarkup,
  sanitizeSvg,
  sanitizeText,
} from '../security/sanitizer'

export type PdfPageSize = 'A4' | 'Letter' | '6x9'
export type PdfMarginPreset = 'compact' | 'standard' | 'wide'
export type PdfFontFamily = 'serif' | 'literary' | 'sans'

export interface PdfExportOptions {
  pageSize: PdfPageSize
  margins: PdfMarginPreset
  fontFamily: PdfFontFamily
  fontSizePt: number
  lineHeight: number
  includeCover: boolean
  includeToc: boolean
  chapterPageBreaks: boolean
}

export const DEFAULT_PDF_EXPORT_OPTIONS: PdfExportOptions = {
  pageSize: 'A4',
  margins: 'standard',
  fontFamily: 'literary',
  fontSizePt: 11,
  lineHeight: 1.55,
  includeCover: true,
  includeToc: true,
  chapterPageBreaks: true,
}

export interface EpubPrintDocumentResult {
  html: string
  title: string
  author: string
  chapterCount: number
  estimatedPages: number
  inlinedImageCount: number
}

interface ManifestItem {
  id: string
  href: string
  mediaType: string
  properties: string
}

const PRINT_CSP = [
  "default-src 'none'",
  "script-src 'none'",
  "style-src 'unsafe-inline'",
  'img-src data:',
  'font-src data:',
  "object-src 'none'",
  "base-uri 'none'",
].join('; ')

const PAGE_SIZE_CSS: Record<PdfPageSize, string> = {
  A4: 'A4',
  Letter: 'letter',
  '6x9': '6in 9in',
}

const MARGIN_CSS: Record<PdfMarginPreset, string> = {
  compact: '12mm 12mm 14mm 12mm',
  standard: '18mm 18mm 20mm 18mm',
  wide: '24mm 24mm 26mm 24mm',
}

const FONT_STACK_CSS: Record<PdfFontFamily, string> = {
  serif: 'Georgia, "Times New Roman", Times, serif',
  literary: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
}

const RASTER_MIME_ALLOWLIST = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/bmp',
])

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
}

const FORBIDDEN_BODY_TAGS = [
  'script',
  'style',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'form',
  'link',
  'meta',
  'base',
  'noscript',
]

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function normalizeArchivePath(raw: string): string {
  const parts = raw.replace(/\\/g, '/').split('/')
  const resolved: string[] = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') {
      resolved.pop()
    } else {
      resolved.push(part)
    }
  }
  return resolved.join('/')
}

function resolveRelativeArchivePath(baseFilePath: string, href: string): string {
  const cleanHref = href.split('#')[0].split('?')[0].trim()
  let decoded: string
  try {
    decoded = decodeURIComponent(cleanHref)
  } catch {
    decoded = cleanHref
  }
  if (decoded.startsWith('/')) {
    return normalizeArchivePath(decoded)
  }
  const slashIdx = baseFilePath.replace(/\\/g, '/').lastIndexOf('/')
  const baseDir = slashIdx >= 0 ? baseFilePath.slice(0, slashIdx + 1) : ''
  return normalizeArchivePath(`${baseDir}${decoded}`)
}

function isExternalUrl(value: string): boolean {
  const trimmed = value.trim().toLowerCase()
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('ftp://')
  )
}

function isUnsafeScheme(value: string): boolean {
  let normalized = ''
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 0x20) {
      normalized += value[i]
    }
  }
  const lower = normalized.toLowerCase()
  return (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html')
  )
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    let part = ''
    for (let j = 0; j < chunk.length; j += 1) {
      part += String.fromCharCode(chunk[j])
    }
    binary += part
  }
  return btoa(binary)
}

function resolveImageMime(path: string, declaredMime?: string): string | null {
  const cleanDeclared = declaredMime?.split(';')[0].trim().toLowerCase()
  if (cleanDeclared === 'image/svg+xml') return 'image/svg+xml'
  if (cleanDeclared && RASTER_MIME_ALLOWLIST.has(cleanDeclared)) {
    return cleanDeclared
  }
  const extMatch = /\.([a-z0-9]+)$/i.exec(path)
  if (!extMatch) return null
  return EXT_TO_MIME[extMatch[1].toLowerCase()] ?? null
}

function buildSafeImageDataUri(
  entryBytes: Uint8Array,
  archivePath: string,
  declaredMime?: string,
): string | null {
  const mime = resolveImageMime(archivePath, declaredMime)
  if (!mime) return null
  if (mime === 'image/svg+xml') {
    const rawSvg = strFromU8(entryBytes)
    const safeSvg = sanitizeSvg(rawSvg)
    if (!safeSvg.trim()) return null
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`
  }
  return `data:${mime};base64,${bytesToBase64(entryBytes)}`
}

function findArchiveEntry(
  entries: Record<string, Uint8Array>,
  lookupMap: Map<string, string>,
  targetPath: string,
): { path: string; bytes: Uint8Array } | null {
  const normalized = normalizeArchivePath(targetPath)
  const exact = entries[normalized]
  if (exact) return { path: normalized, bytes: exact }
  const mappedKey = lookupMap.get(normalized.toLowerCase())
  if (mappedKey && entries[mappedKey]) {
    return { path: mappedKey, bytes: entries[mappedKey] }
  }
  return null
}

function parseXmlDoc(xml: string): Document | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) return null
  return doc
}

function getDcText(opfDoc: Document, localName: string): string {
  const nodes = opfDoc.getElementsByTagNameNS('*', localName)
  if (nodes.length > 0) {
    return sanitizeText(nodes[0].textContent)
  }
  const fallback = opfDoc.getElementsByTagName(`dc:${localName}`)
  if (fallback.length > 0) {
    return sanitizeText(fallback[0].textContent)
  }
  return ''
}

function buildPrintStylesheet(options: PdfExportOptions): string {
  const size = PAGE_SIZE_CSS[options.pageSize]
  const margin = MARGIN_CSS[options.margins]
  const fontStack = FONT_STACK_CSS[options.fontFamily]
  const fontSize = Math.min(14, Math.max(9, options.fontSizePt))
  const lineHeight = Math.min(1.9, Math.max(1.3, options.lineHeight))

  return `
@page {
  size: ${size};
  margin: ${margin};
  @bottom-center {
    content: counter(page);
    font-family: ${fontStack};
    font-size: 8.5pt;
    color: #64748b;
  }
}

@page :first {
  @bottom-center {
    content: normal;
  }
}

* {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #111827;
  font-family: ${fontStack};
  font-size: ${fontSize}pt;
  line-height: ${lineHeight};
}

body {
  orphans: 3;
  widows: 3;
}

.sanctum-print-cover {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 82vh;
  text-align: center;
  padding: 2rem 1rem;
  break-after: page;
  page-break-after: always;
}

.sanctum-print-cover img {
  max-height: 55vh;
  max-width: 75%;
  object-fit: contain;
  margin-bottom: 1.5rem;
  border-radius: 4px;
}

.sanctum-print-cover h1 {
  font-size: 2.1em;
  line-height: 1.2;
  margin: 0 0 0.5em;
  color: #0f172a;
}

.sanctum-print-cover .sanctum-print-author {
  font-size: 1.15em;
  color: #475569;
  margin: 0;
}

.sanctum-print-toc {
  break-after: page;
  page-break-after: always;
  padding-top: 1rem;
}

.sanctum-print-toc h2 {
  font-size: 1.4em;
  border-bottom: 1px solid #cbd5e1;
  padding-bottom: 0.4rem;
  margin: 0 0 1rem;
}

.sanctum-print-toc ol {
  margin: 0;
  padding-left: 1.25rem;
}

.sanctum-print-toc li {
  margin-bottom: 0.45rem;
  color: #1e293b;
}

.sanctum-print-chapter {
  orphans: 3;
  widows: 3;
}

${
  options.chapterPageBreaks
    ? `.sanctum-print-chapter + .sanctum-print-chapter {
  break-before: page;
  page-break-before: always;
}`
    : `.sanctum-print-chapter + .sanctum-print-chapter {
  margin-top: 2.2rem;
  padding-top: 1.2rem;
  border-top: 1px solid #e2e8f0;
}`
}

h1, h2, h3, h4, h5, h6 {
  color: #0f172a;
  line-height: 1.28;
  break-after: avoid;
  page-break-after: avoid;
  margin-top: 1.3em;
  margin-bottom: 0.5em;
}

p {
  margin: 0 0 0.8em;
  orphans: 3;
  widows: 3;
}

blockquote {
  margin: 1em 1.2em;
  padding: 0.2em 0 0.2em 0.9em;
  border-left: 2.5px solid #94a3b8;
  color: #334155;
  break-inside: avoid;
  page-break-inside: avoid;
}

pre {
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  padding: 0.65em 0.8em;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.85em;
  break-inside: avoid;
  page-break-inside: avoid;
}

code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.9em;
}

figure, table {
  break-inside: avoid;
  page-break-inside: avoid;
}

table {
  width: 100%;
  border-collapse: collapse;
  margin: 1em 0;
}

th, td {
  border: 1px solid #cbd5e1;
  padding: 0.4em 0.55em;
  text-align: left;
  font-size: 0.92em;
}

img, svg {
  max-width: 100%;
  height: auto;
}

a {
  color: #0f172a;
  text-decoration: none;
}

@media screen {
  body {
    max-width: 48rem;
    margin: 2rem auto;
    padding: 0 1.25rem 3rem;
  }
}
`.trim()
}

function estimatePrintPages(wordCount: number, options: PdfExportOptions, chapterCount: number): number {
  const baseWordsPerPage =
    options.pageSize === '6x9' ? 290 : options.pageSize === 'Letter' ? 430 : 410
  const fontScale = 11 / Math.max(9, Math.min(14, options.fontSizePt))
  const marginScale =
    options.margins === 'compact' ? 1.18 : options.margins === 'wide' ? 0.84 : 1
  const wordsPerPage = Math.max(120, baseWordsPerPage * fontScale * marginScale)
  const contentPages = Math.max(1, Math.ceil(wordCount / wordsPerPage))
  const extras =
    (options.includeCover ? 1 : 0) +
    (options.includeToc ? 1 : 0) +
    (options.chapterPageBreaks ? Math.floor(Math.max(0, chapterCount - 1) * 0.4) : 0)
  return contentPages + extras
}

const CSS_URL_PATTERN = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi

function sanitizeCssUrlDeclarations(cssText: string): string {
  return cssText.replace(CSS_URL_PATTERN, (full, dq?: string, sq?: string, bare?: string) => {
    const raw = (dq ?? sq ?? bare ?? '').trim()
    if (!raw || isExternalUrl(raw) || isUnsafeScheme(raw)) {
      return 'none'
    }
    if (raw.toLowerCase().startsWith('data:image/svg+xml')) {
      return 'none'
    }
    return full
  })
}

function sanitizePreEmbeddedSvgDataUri(rawUri: string): string | null {
  const lower = rawUri.toLowerCase()
  if (!lower.startsWith('data:image/svg+xml')) {
    return lower.startsWith('data:image/') ? rawUri : null
  }
  const commaIdx = rawUri.indexOf(',')
  if (commaIdx < 0) return null
  const header = rawUri.slice(0, commaIdx)
  const payload = rawUri.slice(commaIdx + 1)
  let decodedSvg: string
  try {
    decodedSvg = header.toLowerCase().includes(';base64')
      ? atob(payload)
      : decodeURIComponent(payload)
  } catch {
    return null
  }
  const safeSvg = sanitizeSvg(decodedSvg)
  if (!safeSvg.trim()) return null
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`
}

function sanitizeAndInlineChapter(
  rawMarkup: string,
  chapterPath: string,
  mediaType: string,
  entries: Record<string, Uint8Array>,
  lookupMap: Map<string, string>,
  manifestByPath: Map<string, ManifestItem>,
): { html: string; title: string; wordCount: number; inlinedImages: number } {
  const preSanitized = sanitizeBookDocumentMarkup(rawMarkup, mediaType)
  const isXml =
    mediaType === 'application/xhtml+xml' || mediaType === 'image/svg+xml'
  const parser = new DOMParser()
  let doc = parser.parseFromString(
    preSanitized,
    isXml ? (mediaType as DOMParserSupportedType) : 'text/html',
  )
  if (isXml && doc.querySelector('parsererror')) {
    doc = parser.parseFromString(preSanitized, 'text/html')
  }

  const headTitle = sanitizeText(doc.querySelector('title')?.textContent)
  const body = doc.body ?? doc.documentElement

  for (const tag of FORBIDDEN_BODY_TAGS) {
    for (const el of Array.from(body.getElementsByTagName(tag))) {
      el.remove()
    }
  }

  let inlinedImages = 0

  for (const img of Array.from(body.querySelectorAll('img'))) {
    const src = img.getAttribute('src')?.trim() ?? ''
    if (!src || isExternalUrl(src) || isUnsafeScheme(src)) {
      img.removeAttribute('src')
      img.removeAttribute('srcset')
      continue
    }
    if (src.startsWith('data:')) {
      const safeData = sanitizePreEmbeddedSvgDataUri(src)
      if (safeData) {
        img.setAttribute('src', safeData)
      } else {
        img.removeAttribute('src')
      }
      continue
    }
    const targetPath = resolveRelativeArchivePath(chapterPath, src)
    const found = findArchiveEntry(entries, lookupMap, targetPath)
    if (!found) {
      img.removeAttribute('src')
      continue
    }
    const declaredMime = manifestByPath.get(found.path.toLowerCase())?.mediaType
    const dataUri = buildSafeImageDataUri(found.bytes, found.path, declaredMime)
    if (dataUri) {
      img.setAttribute('src', dataUri)
      img.removeAttribute('srcset')
      inlinedImages += 1
    } else {
      img.removeAttribute('src')
    }
  }

  for (const sourceEl of Array.from(body.querySelectorAll('source'))) {
    const srcset = sourceEl.getAttribute('srcset')?.trim() ?? ''
    const src = sourceEl.getAttribute('src')?.trim() ?? ''
    if (isExternalUrl(srcset) || isExternalUrl(src) || isUnsafeScheme(srcset) || isUnsafeScheme(src)) {
      sourceEl.remove()
    }
  }

  for (const svgImage of Array.from(body.querySelectorAll('image'))) {
    const hrefAttr = svgImage.hasAttribute('href')
      ? 'href'
      : svgImage.hasAttribute('xlink:href')
        ? 'xlink:href'
        : null
    if (!hrefAttr) continue
    const rawHref = svgImage.getAttribute(hrefAttr)?.trim() ?? ''
    if (!rawHref || isExternalUrl(rawHref) || isUnsafeScheme(rawHref)) {
      svgImage.removeAttribute(hrefAttr)
      continue
    }
    if (rawHref.startsWith('data:image/')) {
      const safeData = sanitizePreEmbeddedSvgDataUri(rawHref)
      if (safeData) {
        svgImage.setAttribute(hrefAttr, safeData)
      } else {
        svgImage.removeAttribute(hrefAttr)
      }
      continue
    }
    const targetPath = resolveRelativeArchivePath(chapterPath, rawHref)
    const found = findArchiveEntry(entries, lookupMap, targetPath)
    if (!found) {
      svgImage.removeAttribute(hrefAttr)
      continue
    }
    const declaredMime = manifestByPath.get(found.path.toLowerCase())?.mediaType
    const dataUri = buildSafeImageDataUri(found.bytes, found.path, declaredMime)
    if (dataUri) {
      svgImage.setAttribute('href', dataUri)
      svgImage.removeAttribute('xlink:href')
      inlinedImages += 1
    } else {
      svgImage.removeAttribute(hrefAttr)
    }
  }

  for (const el of Array.from(body.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      if (name === 'style') {
        const cleanedStyle = sanitizeCssUrlDeclarations(attr.value)
        if (cleanedStyle !== attr.value) {
          el.setAttribute('style', cleanedStyle)
        }
        continue
      }
      if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') {
        el.removeAttribute(attr.name)
        continue
      }
      if (name === 'href' || name === 'src' || name === 'xlink:href' || name === 'poster') {
        const val = attr.value.trim()
        if (isUnsafeScheme(val) || (name !== 'href' && isExternalUrl(val))) {
          el.removeAttribute(attr.name)
        } else if (name === 'href' && isExternalUrl(val)) {
          el.removeAttribute(attr.name)
        }
      }
    }
  }

  const firstHeading = sanitizeText(
    body.querySelector('h1, h2')?.textContent,
  )
  const plainText = (body.textContent ?? '').replace(/\s+/g, ' ').trim()
  const wordCount = plainText ? plainText.split(' ').length : 0

  return {
    html: body.innerHTML,
    title: firstHeading || headTitle,
    wordCount,
    inlinedImages,
  }
}

/**
 * Unpacks an EPUB archive locally via fflate, sanitizes every chapter with
 * Zero-Trust DOMPurify, inlines safe data: images (sanitizing SVGs), strips
 * external URLs, and returns a standalone @page print-ready HTML5 document.
 */
export async function buildPrintableHtmlFromEpub(
  source: Blob | File,
  options: PdfExportOptions,
): Promise<EpubPrintDocumentResult> {
  const rawBytes = new Uint8Array(await source.arrayBuffer())
  const entries = unzipSync(rawBytes)

  const lookupMap = new Map<string, string>()
  for (const key of Object.keys(entries)) {
    const normalized = normalizeArchivePath(key)
    if (normalized !== key) {
      entries[normalized] = entries[key]
    }
    lookupMap.set(normalized.toLowerCase(), normalized)
  }

  const containerEntry = findArchiveEntry(
    entries,
    lookupMap,
    'META-INF/container.xml',
  )
  if (!containerEntry) {
    throw new Error('Invalid EPUB: missing META-INF/container.xml.')
  }

  const containerDoc = parseXmlDoc(strFromU8(containerEntry.bytes))
  const rootfileEl =
    containerDoc?.getElementsByTagNameNS('*', 'rootfile')[0] ??
    containerDoc?.getElementsByTagName('rootfile')[0]
  const opfPathRaw = rootfileEl?.getAttribute('full-path')?.trim()
  if (!opfPathRaw) {
    throw new Error('Invalid EPUB: could not locate package OPF file.')
  }

  const opfEntry = findArchiveEntry(entries, lookupMap, opfPathRaw)
  if (!opfEntry) {
    throw new Error('Invalid EPUB: OPF manifest entry is missing.')
  }

  const opfDoc = parseXmlDoc(strFromU8(opfEntry.bytes))
  if (!opfDoc) {
    throw new Error('Invalid EPUB: malformed package OPF XML.')
  }

  const title = getDcText(opfDoc, 'title') || 'Untitled Book'
  const author = getDcText(opfDoc, 'creator') || 'Unknown Author'

  const manifestById = new Map<string, ManifestItem>()
  const manifestByPath = new Map<string, ManifestItem>()
  const manifestNodes = Array.from(opfDoc.getElementsByTagNameNS('*', 'item'))
  for (const itemEl of manifestNodes) {
    const id = itemEl.getAttribute('id')?.trim()
    const href = itemEl.getAttribute('href')?.trim()
    const mediaType = itemEl.getAttribute('media-type')?.trim() ?? ''
    const properties = itemEl.getAttribute('properties')?.trim() ?? ''
    if (!id || !href) continue
    const resolvedPath = resolveRelativeArchivePath(opfEntry.path, href)
    const item: ManifestItem = { id, href: resolvedPath, mediaType, properties }
    manifestById.set(id, item)
    manifestByPath.set(resolvedPath.toLowerCase(), item)
  }

  const spineIds = Array.from(opfDoc.getElementsByTagNameNS('*', 'itemref'))
    .map((el) => el.getAttribute('idref')?.trim())
    .filter((id): id is string => Boolean(id))

  let coverDataUri: string | null = null
  let inlinedImageCount = 0

  if (options.includeCover) {
    let coverItem: ManifestItem | undefined
    for (const item of manifestById.values()) {
      if (item.properties.split(/\s+/).includes('cover-image')) {
        coverItem = item
        break
      }
    }
    if (!coverItem) {
      const coverMeta = Array.from(
        opfDoc.getElementsByTagNameNS('*', 'meta'),
      ).find((el) => el.getAttribute('name')?.toLowerCase() === 'cover')
      const coverId = coverMeta?.getAttribute('content')?.trim()
      if (coverId) coverItem = manifestById.get(coverId)
    }
    if (coverItem) {
      const coverEntry = findArchiveEntry(entries, lookupMap, coverItem.href)
      if (coverEntry) {
        coverDataUri = buildSafeImageDataUri(
          coverEntry.bytes,
          coverEntry.path,
          coverItem.mediaType,
        )
        if (coverDataUri) inlinedImageCount += 1
      }
    }
  }

  const chapterSections: Array<{ title: string; html: string }> = []
  let totalWords = 0

  for (const idref of spineIds) {
    const item = manifestById.get(idref)
    if (!item) continue
    if (item.properties.split(/\s+/).includes('nav')) continue
    if (
      item.mediaType &&
      !item.mediaType.includes('xhtml') &&
      !item.mediaType.includes('html')
    ) {
      continue
    }
    const chapterEntry = findArchiveEntry(entries, lookupMap, item.href)
    if (!chapterEntry) continue

    const rawMarkup = strFromU8(chapterEntry.bytes)
    const processed = sanitizeAndInlineChapter(
      rawMarkup,
      chapterEntry.path,
      item.mediaType || 'application/xhtml+xml',
      entries,
      lookupMap,
      manifestByPath,
    )
    const chapterTitle =
      processed.title || `Chapter ${chapterSections.length + 1}`
    chapterSections.push({ title: chapterTitle, html: processed.html })
    totalWords += processed.wordCount
    inlinedImageCount += processed.inlinedImages
  }

  if (chapterSections.length === 0) {
    throw new Error('No readable chapters were found inside this EPUB.')
  }

  const coverSection = options.includeCover
    ? `<section class="sanctum-print-cover">
  ${coverDataUri ? `<img src="${coverDataUri}" alt="${escapeHtml(title)} cover" />` : ''}
  <h1>${escapeHtml(title)}</h1>
  <p class="sanctum-print-author">${escapeHtml(author)}</p>
</section>`
    : ''

  const tocSection = options.includeToc
    ? `<nav class="sanctum-print-toc" aria-label="Table of Contents">
  <h2>Contents</h2>
  <ol>
${chapterSections.map((ch) => `    <li>${escapeHtml(ch.title)}</li>`).join('\n')}
  </ol>
</nav>`
    : ''

  const bodySections = chapterSections
    .map(
      (ch) => `<article class="sanctum-print-chapter">
${ch.html}
</article>`,
    )
    .join('\n')

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="${PRINT_CSP}" />
  <title>${escapeHtml(title)}</title>
  <style>
${buildPrintStylesheet(options)}
  </style>
</head>
<body>
${coverSection}
${tocSection}
<main>
${bodySections}
</main>
</body>
</html>`

  return {
    html,
    title,
    author,
    chapterCount: chapterSections.length,
    estimatedPages: estimatePrintPages(totalWords, options, chapterSections.length),
    inlinedImageCount,
  }
}

/**
 * Loads sanitized print HTML inside a hidden sandboxed iframe (NO allow-scripts)
 * via a temporary Blob URL, waits for images to decode, triggers native vector
 * printing, and cleans up the iframe and Blob URL.
 */
export async function triggerSandboxedPrint(html: string): Promise<void> {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  const iframe = document.createElement('iframe')
  iframe.setAttribute('sandbox', 'allow-same-origin allow-modals')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.position = 'fixed'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.style.opacity = '0'
  iframe.style.pointerEvents = 'none'

  let cleaned = false
  let safetyTimer: number | null = null

  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    if (safetyTimer !== null) {
      window.clearTimeout(safetyTimer)
      safetyTimer = null
    }
    iframe.remove()
    URL.revokeObjectURL(url)
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const loadTimer = window.setTimeout(() => {
        reject(new Error('Timed out preparing print preview.'))
      }, 15000)

      iframe.addEventListener(
        'load',
        () => {
          window.clearTimeout(loadTimer)
          resolve()
        },
        { once: true },
      )
      iframe.addEventListener(
        'error',
        () => {
          window.clearTimeout(loadTimer)
          reject(new Error('Failed to load printable document frame.'))
        },
        { once: true },
      )

      iframe.src = url
      document.body.appendChild(iframe)
    })

    const frameWindow = iframe.contentWindow
    const frameDoc = iframe.contentDocument
    if (!frameWindow || !frameDoc) {
      throw new Error('Print frame is unavailable in this browser.')
    }

    const images = Array.from(frameDoc.querySelectorAll('img'))
    await Promise.all(
      images.map((img) =>
        typeof img.decode === 'function'
          ? img.decode().catch(() => undefined)
          : Promise.resolve(),
      ),
    )

    frameWindow.addEventListener('afterprint', cleanup, { once: true })
    safetyTimer = window.setTimeout(cleanup, 60000)
    frameWindow.focus()
    frameWindow.print()
  } catch (err: unknown) {
    cleanup()
    throw err
  }
}

export function downloadPrintableHtml(title: string, html: string): void {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  const fileName = `${slug || 'sanctum-book'}-print.html`
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 0)
  }
}
