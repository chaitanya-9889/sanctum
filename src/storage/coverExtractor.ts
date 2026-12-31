import { strFromU8, unzipSync } from 'fflate'
import { sanitizeSvg } from '../security/sanitizer'

export interface EpubCoverAsset {
  path: string
  mimeType: string
  bytes: Uint8Array
}

interface ManifestItem {
  id: string
  href: string
  resolvedPath: string
  mediaType: string
  properties: string
}

interface GuideRef {
  type: string
  href: string
}

interface ParsedOpf {
  manifestItems: ManifestItem[]
  coverMetaValues: string[]
  guideRefs: GuideRef[]
  spineIds: string[]
}

interface ZipRecord {
  path: string
  bytes: Uint8Array
}

interface ZipIndex {
  exact: Map<string, ZipRecord>
  lower: Map<string, ZipRecord>
  uniqueBase: Map<string, ZipRecord | null>
  all: ZipRecord[]
}

const MAX_COVER_WIDTH = 480
const MAX_RAW_COVER_BYTES = 3 * 1024 * 1024
const MAX_UNRESIZED_RASTER_BYTES = 600 * 1024
const MIN_HEURISTIC_RASTER_BYTES = 4096
const MIN_PORTRAIT_RASTER_BYTES = 12 * 1024
const MAX_SPINE_COVER_TEXT_LEN = 800

const COVER_NAME_HEURISTIC_RE =
  /(^|[^a-z0-9])(cover|bookcover|cvi|cvr|titlepage|jacket|front)([^a-z0-9]|$)|97[89]\d{10}|(^|[^0-9])\d{9}[\dXx]([^0-9]|$)/i
const GUIDE_COVER_HREF_RE = /(?:cover|cvi|title)/i
const EXCLUDED_PORTRAIT_NAME_RE =
  /(?:logo|colophon|icon|ornament|dingbat|barcode|author)/i
const XHTML_IMAGE_REF_RE =
  /(?:src|href|xlink:href)\s*=\s*["']([^"']+\.(?:jpe?g|png|webp|gif|svg)(?:\?[^"']*)?(?:#[^"']*)?)["']/gi

const SUPPORTED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
])

const EXT_TO_IMAGE_MIME: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
}

function safeDecodeUri(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

export function normalizeZipPath(raw: string): string {
  const withoutQuery = raw.split('#')[0].split('?')[0].trim()
  const decoded = safeDecodeUri(withoutQuery.replace(/\\/g, '/'))
  const parts = decoded.split('/')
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

export function resolveZipRelativePath(baseFilePath: string, href: string): string {
  const cleanHref = href.split('#')[0].split('?')[0].trim()
  if (!cleanHref) return ''
  const decodedHref = safeDecodeUri(cleanHref.replace(/\\/g, '/'))
  if (decodedHref.startsWith('/')) {
    return normalizeZipPath(decodedHref)
  }
  const normalizedBase = normalizeZipPath(baseFilePath)
  const slashIdx = normalizedBase.lastIndexOf('/')
  const baseDir = slashIdx >= 0 ? normalizedBase.slice(0, slashIdx + 1) : ''
  return normalizeZipPath(`${baseDir}${decodedHref}`)
}

function getBaseName(path: string): string {
  const normalized = normalizeZipPath(path)
  const slashIdx = normalized.lastIndexOf('/')
  return slashIdx >= 0 ? normalized.slice(slashIdx + 1) : normalized
}

/**
 * Inspects file header magic bytes to determine the true raster MIME type,
 * protecting against EPUB manifests with incorrect media-type or extensions.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg'
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png'
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return 'image/gif'
  }
  return null
}

function resolveImageMime(
  path: string,
  declaredMime?: string,
  bytes?: Uint8Array,
): string | null {
  if (bytes) {
    const magicMime = detectImageMimeFromBytes(bytes)
    if (magicMime) return magicMime
  }
  const cleanDeclared = declaredMime?.split(';')[0].trim().toLowerCase()
  if (cleanDeclared === 'image/jpg') return 'image/jpeg'
  if (cleanDeclared && SUPPORTED_IMAGE_MIMES.has(cleanDeclared)) {
    return cleanDeclared
  }
  const extMatch = /\.([a-z0-9]+)$/i.exec(path)
  if (!extMatch) return null
  return EXT_TO_IMAGE_MIME[extMatch[1].toLowerCase()] ?? null
}

function buildZipIndex(entries: Record<string, Uint8Array>): ZipIndex {
  const exact = new Map<string, ZipRecord>()
  const lower = new Map<string, ZipRecord>()
  const uniqueBase = new Map<string, ZipRecord | null>()
  const all: ZipRecord[] = []

  for (const [rawKey, bytes] of Object.entries(entries)) {
    const normalized = normalizeZipPath(rawKey)
    if (!normalized) continue
    const record: ZipRecord = { path: normalized, bytes }
    exact.set(normalized, record)
    all.push(record)
    const lowerKey = normalized.toLowerCase()
    if (!lower.has(lowerKey)) {
      lower.set(lowerKey, record)
    }
    const baseKey = getBaseName(normalized).toLowerCase()
    if (baseKey) {
      if (!uniqueBase.has(baseKey)) {
        uniqueBase.set(baseKey, record)
      } else {
        // Mark ambiguous basenames null so unique fallback only matches unambiguously.
        uniqueBase.set(baseKey, null)
      }
    }
  }
  return { exact, lower, uniqueBase, all }
}

function lookupZipEntry(zipIndex: ZipIndex, targetPath: string): ZipRecord | null {
  const normalized = normalizeZipPath(targetPath)
  if (!normalized) return null
  const exactHit = zipIndex.exact.get(normalized)
  if (exactHit) return exactHit
  const lowerHit = zipIndex.lower.get(normalized.toLowerCase())
  if (lowerHit) return lowerHit
  const baseKey = getBaseName(normalized).toLowerCase()
  return zipIndex.uniqueBase.get(baseKey) ?? null
}

function readAttr(tagFragment: string, attrName: string): string {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
  const match = re.exec(tagFragment)
  return (match?.[1] ?? match?.[2] ?? '').trim()
}

function parseOpfWithRegex(opfText: string, opfPath: string): ParsedOpf {
  const manifestItems: ManifestItem[] = []
  const coverMetaValues: string[] = []
  const guideRefs: GuideRef[] = []
  const spineIds: string[] = []

  const itemRe = /<\s*(?:[a-z0-9_-]+:)?item\b([^>]*?)\/?\s*>/gi
  let match: RegExpExecArray | null
  while ((match = itemRe.exec(opfText)) !== null) {
    const attrs = match[1]
    const href = readAttr(attrs, 'href')
    if (!href) continue
    manifestItems.push({
      id: readAttr(attrs, 'id'),
      href,
      resolvedPath: resolveZipRelativePath(opfPath, href),
      mediaType: readAttr(attrs, 'media-type'),
      properties: readAttr(attrs, 'properties'),
    })
  }

  const metaRe = /<\s*(?:[a-z0-9_-]+:)?meta\b([^>]*?)\/?\s*>/gi
  while ((match = metaRe.exec(opfText)) !== null) {
    const attrs = match[1]
    if (readAttr(attrs, 'name').toLowerCase() === 'cover') {
      const content = readAttr(attrs, 'content')
      if (content) coverMetaValues.push(content)
    }
  }

  const refRe = /<\s*(?:[a-z0-9_-]+:)?reference\b([^>]*?)\/?\s*>/gi
  while ((match = refRe.exec(opfText)) !== null) {
    const attrs = match[1]
    const href = readAttr(attrs, 'href')
    if (!href) continue
    guideRefs.push({ type: readAttr(attrs, 'type').toLowerCase(), href })
  }

  const spineRe = /<\s*(?:[a-z0-9_-]+:)?itemref\b([^>]*?)\/?\s*>/gi
  while ((match = spineRe.exec(opfText)) !== null) {
    const idref = readAttr(match[1], 'idref')
    if (idref) spineIds.push(idref)
  }

  return { manifestItems, coverMetaValues, guideRefs, spineIds }
}

function parseOpf(opfText: string, opfPath: string): ParsedOpf {
  const doc = new DOMParser().parseFromString(opfText, 'application/xml')
  if (doc.querySelector('parsererror')) {
    return parseOpfWithRegex(opfText, opfPath)
  }

  const manifestItems: ManifestItem[] = []
  for (const el of Array.from(doc.getElementsByTagNameNS('*', 'item'))) {
    const href = el.getAttribute('href')?.trim() ?? ''
    if (!href) continue
    manifestItems.push({
      id: el.getAttribute('id')?.trim() ?? '',
      href,
      resolvedPath: resolveZipRelativePath(opfPath, href),
      mediaType: el.getAttribute('media-type')?.trim() ?? '',
      properties: el.getAttribute('properties')?.trim() ?? '',
    })
  }

  const coverMetaValues: string[] = []
  for (const metaEl of Array.from(doc.getElementsByTagNameNS('*', 'meta'))) {
    if (metaEl.getAttribute('name')?.trim().toLowerCase() !== 'cover') continue
    const content = metaEl.getAttribute('content')?.trim()
    if (content) coverMetaValues.push(content)
  }

  const guideRefs: GuideRef[] = []
  for (const refEl of Array.from(doc.getElementsByTagNameNS('*', 'reference'))) {
    const href = refEl.getAttribute('href')?.trim() ?? ''
    if (!href) continue
    guideRefs.push({
      type: refEl.getAttribute('type')?.trim().toLowerCase() ?? '',
      href,
    })
  }

  const spineIds = Array.from(doc.getElementsByTagNameNS('*', 'itemref'))
    .map((el) => el.getAttribute('idref')?.trim() ?? '')
    .filter(Boolean)

  // Supplement with regex fallback if an unusual namespace prefix prevented DOM matches.
  if (manifestItems.length === 0 || coverMetaValues.length === 0) {
    const fallback = parseOpfWithRegex(opfText, opfPath)
    return {
      manifestItems: manifestItems.length > 0 ? manifestItems : fallback.manifestItems,
      coverMetaValues:
        coverMetaValues.length > 0 ? coverMetaValues : fallback.coverMetaValues,
      guideRefs: guideRefs.length > 0 ? guideRefs : fallback.guideRefs,
      spineIds: spineIds.length > 0 ? spineIds : fallback.spineIds,
    }
  }

  return { manifestItems, coverMetaValues, guideRefs, spineIds }
}

function parseHtmlOrXhtml(markup: string): Document {
  const parser = new DOMParser()
  const xmlDoc = parser.parseFromString(markup, 'application/xhtml+xml')
  if (!xmlDoc.querySelector('parsererror')) {
    return xmlDoc
  }
  return parser.parseFromString(markup, 'text/html')
}

function isTinyExplicitElement(el: Element): boolean {
  const attrW = Number.parseFloat(el.getAttribute('width') ?? '')
  const attrH = Number.parseFloat(el.getAttribute('height') ?? '')
  if (Number.isFinite(attrW) && attrW > 0 && attrW < 32) return true
  if (Number.isFinite(attrH) && attrH > 0 && attrH < 32) return true
  return false
}

function extractCoverImagesFromXhtml(
  xhtmlBytes: Uint8Array,
  xhtmlPath: string,
  zipIndex: ZipIndex,
  manifestByPath: Map<string, ManifestItem>,
  requireCoverLikeText: boolean,
  pickLargest: boolean,
): EpubCoverAsset | null {
  const markup = strFromU8(xhtmlBytes)
  const doc = parseHtmlOrXhtml(markup)
  const body = doc.body ?? doc.documentElement

  if (requireCoverLikeText) {
    const plainTextLen = (body.textContent ?? '').replace(/\s+/g, ' ').trim().length
    if (plainTextLen >= MAX_SPINE_COVER_TEXT_LEN) return null
  }

  const candidateHrefs: string[] = []
  const seenHrefs = new Set<string>()
  const pushHref = (href: string | null | undefined) => {
    const trimmed = href?.trim()
    if (!trimmed || /^(?:https?:|data:|javascript:)/i.test(trimmed)) return
    if (!seenHrefs.has(trimmed)) {
      seenHrefs.add(trimmed)
      candidateHrefs.push(trimmed)
    }
  }

  for (const img of Array.from(body.querySelectorAll('img'))) {
    if (isTinyExplicitElement(img)) continue
    pushHref(img.getAttribute('src'))
  }

  for (const svgImg of Array.from(body.querySelectorAll('image'))) {
    pushHref(svgImg.getAttribute('href'))
    pushHref(svgImg.getAttribute('xlink:href'))
    pushHref(svgImg.getAttributeNS('http://www.w3.org/1999/xlink', 'href'))
  }

  // Regex fallback handles HTML5 <svg><image> or malformed XHTML entities (&nbsp;).
  XHTML_IMAGE_REF_RE.lastIndex = 0
  let regexMatch: RegExpExecArray | null
  while ((regexMatch = XHTML_IMAGE_REF_RE.exec(markup)) !== null) {
    pushHref(regexMatch[1])
  }

  const assets: EpubCoverAsset[] = []
  const seenAssetPaths = new Set<string>()
  for (const href of candidateHrefs) {
    const resolved = resolveZipRelativePath(xhtmlPath, href)
    const entry = lookupZipEntry(zipIndex, resolved)
    if (!entry || seenAssetPaths.has(entry.path.toLowerCase())) continue
    const declaredMime = manifestByPath.get(entry.path.toLowerCase())?.mediaType
    const mimeType = resolveImageMime(entry.path, declaredMime, entry.bytes)
    if (mimeType) {
      seenAssetPaths.add(entry.path.toLowerCase())
      assets.push({ path: entry.path, mimeType, bytes: entry.bytes })
    }
  }

  if (assets.length === 0) return null
  if (pickLargest) {
    assets.sort((a, b) => b.bytes.byteLength - a.bytes.byteLength)
  }
  return assets[0]
}

function resolveItemAsCover(
  item: ManifestItem,
  zipIndex: ZipIndex,
  manifestByPath: Map<string, ManifestItem>,
): EpubCoverAsset | null {
  const entry = lookupZipEntry(zipIndex, item.resolvedPath)
  if (!entry) return null

  const imageMime = resolveImageMime(entry.path, item.mediaType, entry.bytes)
  if (imageMime) {
    return { path: entry.path, mimeType: imageMime, bytes: entry.bytes }
  }

  const isHtmlDoc =
    item.mediaType.includes('xhtml') ||
    item.mediaType.includes('html') ||
    /\.(?:xhtml|html|htm)$/i.test(entry.path)
  if (isHtmlDoc) {
    return extractCoverImagesFromXhtml(
      entry.bytes,
      entry.path,
      zipIndex,
      manifestByPath,
      false,
      false,
    )
  }
  return null
}

function parseArchiveAndOpf(zipBytes: Uint8Array): {
  zipIndex: ZipIndex
  opfPath: string
  parsedOpf: ParsedOpf | null
  manifestByPath: Map<string, ManifestItem>
} | null {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(zipBytes)
  } catch {
    return null
  }

  const zipIndex = buildZipIndex(entries)
  const manifestByPath = new Map<string, ManifestItem>()
  let opfPath = ''
  let opfText = ''

  const containerEntry = lookupZipEntry(zipIndex, 'META-INF/container.xml')
  if (containerEntry) {
    const containerXml = strFromU8(containerEntry.bytes)
    const containerDoc = new DOMParser().parseFromString(
      containerXml,
      'application/xml',
    )
    const rootfile =
      containerDoc.getElementsByTagNameNS('*', 'rootfile')[0] ??
      containerDoc.getElementsByTagName('rootfile')[0]
    let fullPath = rootfile?.getAttribute('full-path')?.trim() ?? ''
    if (!fullPath) {
      const m = /full-path\s*=\s*["']([^"']+)["']/i.exec(containerXml)
      fullPath = m?.[1]?.trim() ?? ''
    }
    if (fullPath) {
      const opfEntry = lookupZipEntry(zipIndex, fullPath)
      if (opfEntry) {
        opfPath = opfEntry.path
        opfText = strFromU8(opfEntry.bytes)
      }
    }
  }

  if (!opfText) {
    const fallbackOpf = zipIndex.all.find((rec) => /\.opf$/i.test(rec.path))
    if (fallbackOpf) {
      opfPath = fallbackOpf.path
      opfText = strFromU8(fallbackOpf.bytes)
    }
  }

  if (!opfText) {
    return { zipIndex, opfPath: '', parsedOpf: null, manifestByPath }
  }

  const parsedOpf = parseOpf(opfText, opfPath)
  for (const item of parsedOpf.manifestItems) {
    manifestByPath.set(item.resolvedPath.toLowerCase(), item)
  }

  return { zipIndex, opfPath, parsedOpf, manifestByPath }
}

/**
 * Returns image counts and sample filenames (never book text) for diagnostics.
 */
export function inspectEpubImages(zipBytes: Uint8Array): {
  imageCountInZip: number
  sampleImageNames: string[]
} {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(zipBytes)
  } catch {
    return { imageCountInZip: 0, sampleImageNames: [] }
  }
  const names: string[] = []
  for (const [key, bytes] of Object.entries(entries)) {
    const normalized = normalizeZipPath(key)
    if (!normalized) continue
    if (resolveImageMime(normalized, undefined, bytes)) {
      names.push(normalized)
    }
  }
  return {
    imageCountInZip: names.length,
    sampleImageNames: names.slice(0, 12),
  }
}

/**
 * Pure Tiers 1–4 EPUB cover asset locator (zero canvas/Image decoding needed):
 * 1. OPF EPUB 3 cover-image & EPUB 2 <meta name="cover"> (id, href, or basename)
 * 2. OPF <guide> cover / title-page / cover-like href
 * 3. First 3 spine documents (< 800 chars text, largest referenced image)
 * 4. Expanded publisher filename/id heuristics (cover, cvi, cvr, titlepage, jacket, front, bookcover, ISBN)
 */
export function findEpubCoverAsset(zipBytes: Uint8Array): EpubCoverAsset | null {
  const parsed = parseArchiveAndOpf(zipBytes)
  if (!parsed) return null
  const { zipIndex, opfPath, parsedOpf, manifestByPath } = parsed

  if (parsedOpf) {
    const manifestById = new Map<string, ManifestItem>()
    const manifestByIdLower = new Map<string, ManifestItem>()
    for (const item of parsedOpf.manifestItems) {
      if (item.id) {
        manifestById.set(item.id, item)
        manifestByIdLower.set(item.id.toLowerCase(), item)
      }
    }

    // Tier 1a: EPUB 3 properties="cover-image"
    for (const item of parsedOpf.manifestItems) {
      if (item.properties.split(/\s+/).includes('cover-image')) {
        const asset = resolveItemAsCover(item, zipIndex, manifestByPath)
        if (asset) return asset
      }
    }

    // Tier 1b: EPUB 2 <meta name="cover" content="...">
    for (const content of parsedOpf.coverMetaValues) {
      const normalizedContent = normalizeZipPath(content)
      const contentLower = normalizedContent.toLowerCase()
      const contentBaseLower = getBaseName(normalizedContent).toLowerCase()

      const matched =
        manifestById.get(content) ??
        manifestByIdLower.get(content.toLowerCase()) ??
        manifestByPath.get(contentLower) ??
        parsedOpf.manifestItems.find((item) => {
          const itemHrefNorm = normalizeZipPath(item.href).toLowerCase()
          const itemBase = getBaseName(item.resolvedPath).toLowerCase()
          return (
            itemHrefNorm === contentLower ||
            item.resolvedPath.toLowerCase().endsWith(`/${contentLower}`) ||
            itemBase === contentBaseLower
          )
        })

      if (matched) {
        const asset = resolveItemAsCover(matched, zipIndex, manifestByPath)
        if (asset) return asset
      } else {
        const directEntry = lookupZipEntry(
          zipIndex,
          opfPath ? resolveZipRelativePath(opfPath, content) : content,
        )
        if (directEntry) {
          const directMime = resolveImageMime(
            directEntry.path,
            undefined,
            directEntry.bytes,
          )
          if (directMime) {
            return {
              path: directEntry.path,
              mimeType: directMime,
              bytes: directEntry.bytes,
            }
          }
        }
      }
    }

    // Tier 2: OPF <guide> references (cover, title-page, or href containing cover/cvi/title)
    const prioritizedGuideRefs = [
      ...parsedOpf.guideRefs.filter((r) => r.type === 'cover'),
      ...parsedOpf.guideRefs.filter((r) => r.type === 'title-page'),
      ...parsedOpf.guideRefs.filter(
        (r) =>
          r.type !== 'cover' &&
          r.type !== 'title-page' &&
          GUIDE_COVER_HREF_RE.test(r.href),
      ),
    ]
    for (const ref of prioritizedGuideRefs) {
      const resolved = resolveZipRelativePath(opfPath, ref.href)
      const refEntry = lookupZipEntry(zipIndex, resolved)
      if (!refEntry) continue
      const refMime = resolveImageMime(refEntry.path, undefined, refEntry.bytes)
      if (refMime) {
        return { path: refEntry.path, mimeType: refMime, bytes: refEntry.bytes }
      }
      const fromXhtml = extractCoverImagesFromXhtml(
        refEntry.bytes,
        refEntry.path,
        zipIndex,
        manifestByPath,
        false,
        true,
      )
      if (fromXhtml) return fromXhtml
    }

    // Tier 3: First 3 spine documents (< 800 chars text, largest image)
    for (const idref of parsedOpf.spineIds.slice(0, 3)) {
      const item =
        manifestById.get(idref) ?? manifestByIdLower.get(idref.toLowerCase())
      if (!item) continue
      const entry = lookupZipEntry(zipIndex, item.resolvedPath)
      if (!entry) continue
      const fromSpine = extractCoverImagesFromXhtml(
        entry.bytes,
        entry.path,
        zipIndex,
        manifestByPath,
        true,
        true,
      )
      if (fromSpine) return fromSpine
    }
  }

  // Tier 4: Expanded publisher filename/id heuristics (preferring >= 4 KB rasters)
  const heuristicCandidates: EpubCoverAsset[] = []
  const seenPaths = new Set<string>()

  for (const item of parsedOpf?.manifestItems ?? []) {
    const entry = lookupZipEntry(zipIndex, item.resolvedPath)
    if (!entry) continue
    const mimeType = resolveImageMime(entry.path, item.mediaType, entry.bytes)
    if (!mimeType) continue
    const baseName = getBaseName(entry.path)
    if (
      COVER_NAME_HEURISTIC_RE.test(item.id) ||
      COVER_NAME_HEURISTIC_RE.test(baseName)
    ) {
      const key = entry.path.toLowerCase()
      if (!seenPaths.has(key)) {
        seenPaths.add(key)
        heuristicCandidates.push({
          path: entry.path,
          mimeType,
          bytes: entry.bytes,
        })
      }
    }
  }

  for (const entry of zipIndex.all) {
    const key = entry.path.toLowerCase()
    if (seenPaths.has(key)) continue
    const mimeType = resolveImageMime(entry.path, undefined, entry.bytes)
    if (!mimeType) continue
    const baseName = getBaseName(entry.path)
    if (COVER_NAME_HEURISTIC_RE.test(baseName)) {
      seenPaths.add(key)
      heuristicCandidates.push({
        path: entry.path,
        mimeType,
        bytes: entry.bytes,
      })
    }
  }

  if (heuristicCandidates.length === 0) return null

  const largeRasters = heuristicCandidates
    .filter(
      (c) =>
        c.mimeType !== 'image/svg+xml' &&
        c.bytes.byteLength >= MIN_HEURISTIC_RASTER_BYTES,
    )
    .sort((a, b) => b.bytes.byteLength - a.bytes.byteLength)

  if (largeRasters.length > 0) return largeRasters[0]

  heuristicCandidates.sort((a, b) => b.bytes.byteLength - a.bytes.byteLength)
  return heuristicCandidates[0]
}

function collectPortraitFallbackCandidates(zipBytes: Uint8Array): EpubCoverAsset[] {
  const parsed = parseArchiveAndOpf(zipBytes)
  if (!parsed) return []
  const { zipIndex, parsedOpf } = parsed

  const candidates: EpubCoverAsset[] = []
  const seen = new Set<string>()

  const consider = (entry: ZipRecord, declaredMime?: string) => {
    const key = entry.path.toLowerCase()
    if (seen.has(key)) return
    const baseName = getBaseName(entry.path)
    if (EXCLUDED_PORTRAIT_NAME_RE.test(baseName)) return
    const mimeType = resolveImageMime(entry.path, declaredMime, entry.bytes)
    if (!mimeType || mimeType === 'image/svg+xml') return
    if (entry.bytes.byteLength < MIN_PORTRAIT_RASTER_BYTES) return
    if (entry.bytes.byteLength > MAX_RAW_COVER_BYTES) return
    seen.add(key)
    candidates.push({ path: entry.path, mimeType, bytes: entry.bytes })
  }

  for (const item of parsedOpf?.manifestItems ?? []) {
    const entry = lookupZipEntry(zipIndex, item.resolvedPath)
    if (entry) consider(entry, item.mediaType)
  }
  for (const entry of zipIndex.all) {
    consider(entry)
  }

  return candidates.slice(0, 20)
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

interface DecodedCoverResult {
  width: number
  height: number
  resizedDataUrl: string | null
}

async function decodeAndResizeImage(
  dataUrl: string,
): Promise<DecodedCoverResult | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null
  }
  return new Promise<DecodedCoverResult | null>((resolve) => {
    let settled = false
    const finish = (value: DecodedCoverResult | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), 1500)

    const img = new Image()
    img.onload = () => {
      try {
        const natW = img.naturalWidth || img.width
        const natH = img.naturalHeight || img.height
        if (natW <= 0 || natH <= 0) {
          finish(null)
          return
        }
        const scale = natW > MAX_COVER_WIDTH ? MAX_COVER_WIDTH / natW : 1
        const targetW = Math.max(1, Math.round(natW * scale))
        const targetH = Math.max(1, Math.round(natH * scale))
        const canvas = document.createElement('canvas')
        canvas.width = targetW
        canvas.height = targetH
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          finish({ width: natW, height: natH, resizedDataUrl: null })
          return
        }
        ctx.drawImage(img, 0, 0, targetW, targetH)
        const webp = canvas.toDataURL('image/webp', 0.82)
        if (webp.startsWith('data:image/webp')) {
          canvas.width = 0
          canvas.height = 0
          finish({ width: natW, height: natH, resizedDataUrl: webp })
          return
        }
        const jpeg = canvas.toDataURL('image/jpeg', 0.82)
        canvas.width = 0
        canvas.height = 0
        finish({
          width: natW,
          height: natH,
          resizedDataUrl: jpeg.startsWith('data:image/jpeg') ? jpeg : null,
        })
      } catch {
        finish(null)
      }
    }
    img.onerror = () => finish(null)
    img.src = dataUrl
  })
}

/**
 * Tier 6 safe encoding: detects MIME from magic bytes, sanitizes SVGs,
 * resizes via <canvas> (<= 480px wide), and falls back to raw base64 data: URL
 * when <= 600 KB and canvas resizing is unavailable/fails.
 */
export async function encodeCoverAssetToDataUrl(
  asset: EpubCoverAsset,
): Promise<string | null> {
  if (
    asset.bytes.byteLength === 0 ||
    asset.bytes.byteLength > MAX_RAW_COVER_BYTES
  ) {
    return null
  }

  const effectiveMime =
    detectImageMimeFromBytes(asset.bytes) ?? asset.mimeType

  let initialUrl: string
  if (effectiveMime === 'image/svg+xml') {
    const safeSvg = sanitizeSvg(strFromU8(asset.bytes))
    if (!safeSvg.trim()) return null
    initialUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`
  } else {
    initialUrl = `data:${effectiveMime};base64,${bytesToBase64(asset.bytes)}`
  }

  const decoded = await decodeAndResizeImage(initialUrl)
  if (decoded?.resizedDataUrl) return decoded.resizedDataUrl

  if (effectiveMime === 'image/svg+xml') {
    return initialUrl
  }
  return asset.bytes.byteLength <= MAX_UNRESIZED_RASTER_BYTES
    ? initialUrl
    : null
}

/**
 * Universal 6-tier fallback cover extractor for EPUB 2/3 archives.
 * Runs Tiers 1–4 first, then Tier 5 portrait-aspect raster inspection,
 * and encodes safely via Tier 6 (magic-byte MIME, SVG sanitize, <= 480px resize).
 */
export async function extractEpubCoverFallback(
  source: Blob | Uint8Array,
): Promise<string | null> {
  const bytes =
    source instanceof Uint8Array
      ? source
      : new Uint8Array(await source.arrayBuffer())

  const directAsset = findEpubCoverAsset(bytes)
  if (directAsset) {
    const encoded = await encodeCoverAssetToDataUrl(directAsset)
    if (encoded) return encoded
  }

  // Tier 5: Portrait-aspect raster image fallback (>= 12 KB, excluding logos/icons)
  const portraitCandidates = collectPortraitFallbackCandidates(bytes)
  for (const candidate of portraitCandidates) {
    const mime = detectImageMimeFromBytes(candidate.bytes) ?? candidate.mimeType
    const dataUrl = `data:${mime};base64,${bytesToBase64(candidate.bytes)}`
    const decoded = await decodeAndResizeImage(dataUrl)
    if (!decoded) continue
    const ratio = decoded.height / Math.max(1, decoded.width)
    if (
      decoded.width >= 200 &&
      decoded.height >= 280 &&
      ratio >= 1.15 &&
      ratio <= 2.0
    ) {
      if (decoded.resizedDataUrl) return decoded.resizedDataUrl
      if (candidate.bytes.byteLength <= MAX_UNRESIZED_RASTER_BYTES) {
        return dataUrl
      }
    }
  }

  return null
}
