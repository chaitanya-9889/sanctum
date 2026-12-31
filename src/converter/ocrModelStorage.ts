import {
  deleteFallbackBlob,
  getFallbackBlob,
  getSetting,
  putFallbackBlob,
  setSetting,
} from '../storage/db'
import type { StorageBackend } from '../types/book'

const OCR_MODELS_OPFS_DIR = 'ocr-models'
const OCR_MODELS_INDEX_KEY = 'ocrModelsIndex'
const OCR_FALLBACK_ID_PREFIX = 'ocr-model-'
const OCR_SELF_HOSTED_PREFIX = '/ocr'
const MAX_MODEL_BYTES = 150 * 1024 * 1024
const SAFE_LANG_CODE_RE = /^[a-z0-9_-]{2,24}$/

export interface StoredOcrLanguage {
  lang: string
  fileName: string
  size: number
  gzipped: boolean
  backend: StorageBackend
  updatedAt: number
}

export interface ResolvedOcrLanguageData {
  code: string
  data: Uint8Array
  source: 'self-hosted' | 'stored'
}

export function isGzippedBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
}

export function validateOcrLangCode(raw: string): string {
  const normalized = raw.trim().toLowerCase()
  if (!SAFE_LANG_CODE_RE.test(normalized)) {
    throw new Error(
      'Invalid OCR language code. Use letters, numbers, underscores, or hyphens.',
    )
  }
  return normalized
}

export function parseOcrLanguageFromFileName(fileName: string): {
  lang: string
  gzipped: boolean
} {
  const trimmed = fileName.trim()
  const lower = trimmed.toLowerCase()
  if (lower.endsWith('.traineddata.gz')) {
    const stem = trimmed.slice(0, -'.traineddata.gz'.length)
    return { lang: validateOcrLangCode(stem), gzipped: true }
  }
  if (lower.endsWith('.traineddata')) {
    const stem = trimmed.slice(0, -'.traineddata'.length)
    return { lang: validateOcrLangCode(stem), gzipped: false }
  }
  throw new Error(
    'Unsupported OCR model file. Choose a .traineddata or .traineddata.gz file (e.g., eng.traineddata.gz).',
  )
}

function getFallbackBlobKey(lang: string): string {
  return `${OCR_FALLBACK_ID_PREFIX}${lang}`
}

function getOpfsFileName(lang: string, gzipped: boolean): string {
  return `${lang}.traineddata${gzipped ? '.gz' : ''}`
}

async function resolveOpfsOcrDir(): Promise<FileSystemDirectoryHandle | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.getDirectory !== 'function'
  ) {
    return null
  }
  try {
    const root = await navigator.storage.getDirectory()
    return await root.getDirectoryHandle(OCR_MODELS_OPFS_DIR, { create: true })
  } catch {
    return null
  }
}

async function readIndex(): Promise<StoredOcrLanguage[]> {
  const stored = await getSetting<StoredOcrLanguage[]>(OCR_MODELS_INDEX_KEY)
  if (!Array.isArray(stored)) return []
  return stored.filter(
    (item): item is StoredOcrLanguage =>
      Boolean(item) &&
      typeof item.lang === 'string' &&
      SAFE_LANG_CODE_RE.test(item.lang),
  )
}

async function writeIndex(entries: StoredOcrLanguage[]): Promise<void> {
  const sorted = [...entries].sort((a, b) => a.lang.localeCompare(b.lang))
  await setSetting(OCR_MODELS_INDEX_KEY, sorted)
}

export async function listStoredOcrLanguages(): Promise<StoredOcrLanguage[]> {
  return readIndex()
}

export async function saveOcrLanguagePack(
  file: File,
): Promise<StoredOcrLanguage> {
  const { lang, gzipped: extGzipped } = parseOcrLanguageFromFileName(file.name)
  if (file.size === 0) {
    throw new Error('The selected OCR model file is empty.')
  }
  if (file.size > MAX_MODEL_BYTES) {
    throw new Error('OCR model file exceeds the 150 MB local storage limit.')
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer())
  const gzipped = extGzipped || isGzippedBytes(rawBytes)
  const storedFileName = getOpfsFileName(lang, gzipped)
  const blob = new Blob([rawBytes], {
    type: gzipped ? 'application/gzip' : 'application/octet-stream',
  })

  let backend: StorageBackend = 'indexeddb'
  const dir = await resolveOpfsOcrDir()
  if (dir) {
    try {
      // Remove alternate extension if overwriting an older copy for the same language.
      await dir.removeEntry(getOpfsFileName(lang, !gzipped)).catch(() => undefined)
      const handle = await dir.getFileHandle(storedFileName, { create: true })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      backend = 'opfs'
    } catch {
      backend = 'indexeddb'
    }
  }

  if (backend === 'indexeddb') {
    await putFallbackBlob(getFallbackBlobKey(lang), blob)
  } else {
    // Ensure stale IDB fallback doesn't shadow an updated OPFS copy.
    await deleteFallbackBlob(getFallbackBlobKey(lang)).catch(() => undefined)
  }

  const entry: StoredOcrLanguage = {
    lang,
    fileName: storedFileName,
    size: rawBytes.byteLength,
    gzipped,
    backend,
    updatedAt: Date.now(),
  }

  const existing = await readIndex()
  const next = existing.filter((item) => item.lang !== lang)
  next.push(entry)
  await writeIndex(next)
  return entry
}

export async function getOcrLanguagePack(
  langInput: string,
): Promise<Uint8Array | null> {
  const lang = validateOcrLangCode(langInput)
  const index = await readIndex()
  const entry = index.find((item) => item.lang === lang)

  const dir = await resolveOpfsOcrDir()
  if (dir) {
    const candidates = entry
      ? [entry.fileName, getOpfsFileName(lang, !entry.gzipped)]
      : [getOpfsFileName(lang, true), getOpfsFileName(lang, false)]
    for (const candidate of candidates) {
      try {
        const handle = await dir.getFileHandle(candidate)
        const file = await handle.getFile()
        return new Uint8Array(await file.arrayBuffer())
      } catch {
        // Try next candidate or IndexedDB fallback.
      }
    }
  }

  const fallback = await getFallbackBlob(getFallbackBlobKey(lang))
  if (!fallback) return null
  return new Uint8Array(await fallback.arrayBuffer())
}

export async function deleteOcrLanguagePack(langInput: string): Promise<void> {
  const lang = validateOcrLangCode(langInput)
  const dir = await resolveOpfsOcrDir()
  if (dir) {
    await dir.removeEntry(getOpfsFileName(lang, true)).catch(() => undefined)
    await dir.removeEntry(getOpfsFileName(lang, false)).catch(() => undefined)
  }
  await deleteFallbackBlob(getFallbackBlobKey(lang)).catch(() => undefined)
  const existing = await readIndex()
  await writeIndex(existing.filter((item) => item.lang !== lang))
}

function isNonHtmlResponse(response: Response): boolean {
  if (!response.ok) return false
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
  return !contentType.includes('text/html')
}

export async function probeSelfHostedOcrModel(
  langInput = 'eng',
): Promise<boolean> {
  if (typeof fetch !== 'function') return false
  let lang: string
  try {
    lang = validateOcrLangCode(langInput)
  } catch {
    return false
  }
  try {
    const url = `${OCR_SELF_HOSTED_PREFIX}/${encodeURIComponent(lang)}.traineddata.gz`
    const response = await fetch(url, { method: 'HEAD', cache: 'no-cache' })
    return isNonHtmlResponse(response)
  } catch {
    return false
  }
}

async function fetchSelfHostedOcrModel(
  lang: string,
): Promise<Uint8Array | null> {
  if (typeof fetch !== 'function') return null
  try {
    const url = `${OCR_SELF_HOSTED_PREFIX}/${encodeURIComponent(lang)}.traineddata.gz`
    const response = await fetch(url)
    if (!isNonHtmlResponse(response)) return null
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength < 1024) return null
    // Guard against SPA fallback returning HTML with an unexpected MIME type.
    if (!isGzippedBytes(bytes) && bytes[0] === 0x3c) return null
    return bytes
  } catch {
    return null
  }
}

export async function resolveOcrLanguageData(
  langInput: string,
): Promise<ResolvedOcrLanguageData | null> {
  const lang = validateOcrLangCode(langInput)

  const selfHosted = await fetchSelfHostedOcrModel(lang)
  if (selfHosted) {
    return { code: lang, data: selfHosted, source: 'self-hosted' }
  }

  const stored = await getOcrLanguagePack(lang)
  if (stored && stored.byteLength > 0) {
    return { code: lang, data: stored, source: 'stored' }
  }

  return null
}
