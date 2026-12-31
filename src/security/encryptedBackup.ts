import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate'
import { validateCatalogUrl } from '../opds/opdsParser'
import {
  clearLibraryDataForRestore,
  getAllProgress,
  getReaderPreferences,
  listAllAnnotations,
  listBooks,
  listOpdsCatalogs,
  listReadingSessions,
  listShelves,
  listVocabularyCards,
  saveAnnotation,
  saveBook,
  saveOpdsCatalog,
  saveProgress,
  saveReaderPreferences,
  saveReadingSession,
  saveShelf,
  saveVocabularyCard,
} from '../storage/db'
import { binaryStorage } from '../storage/opfs'
import type { ReadingSessionRecord } from '../types/analytics'
import type {
  AnnotationRecord,
  BookRecord,
  ReaderPreferences,
  ReadingProgress,
  ShelfRecord,
} from '../types/book'
import type {
  OpdsCatalogRecord,
  VocabularyCardRecord,
} from '../types/study'
import { sanitizeText } from './sanitizer'

export const BACKUP_MAGIC = 'SANCTUM_ENCRYPTED_BACKUP'
export const BACKUP_VERSION = 1
export const DEFAULT_PBKDF2_ITERATIONS = 600_000
const MIN_PBKDF2_ITERATIONS = 1_000
const MAX_PBKDF2_ITERATIONS = 2_000_000
const SALT_BYTES = 16
const IV_BYTES = 12

export type BackupScope = 'full' | 'metadata-and-notes' | 'notes-only'
export type RestoreMode = 'merge' | 'replace'

export interface SanctumEncryptedArchive {
  magic: typeof BACKUP_MAGIC
  version: typeof BACKUP_VERSION
  createdAt: number
  kdf: {
    name: 'PBKDF2'
    hash: 'SHA-256'
    iterations: number
    saltB64: string
  }
  cipher: {
    name: 'AES-GCM'
    ivB64: string
  }
  scope: BackupScope
  ciphertextB64: string
}

interface BackupBinaryEntry {
  bookId: string
  mimeType: string
  dataB64: string
}

interface NotesOnlyBookDescriptor {
  id: string
  title: string
  author: string
  sha256: string
}

export interface BackupPayload {
  version: typeof BACKUP_VERSION
  scope: BackupScope
  exportedAt: number
  books?: BookRecord[]
  bookDescriptors?: NotesOnlyBookDescriptor[]
  shelves?: ShelfRecord[]
  progress?: ReadingProgress[]
  annotations?: AnnotationRecord[]
  readingSessions?: ReadingSessionRecord[]
  vocabulary?: VocabularyCardRecord[]
  opdsCatalogs?: OpdsCatalogRecord[]
  readerPreferences?: ReaderPreferences
  binaries?: BackupBinaryEntry[]
}

export interface BackupExportStats {
  scope: BackupScope
  booksCount: number
  binariesCount: number
  skippedFolderBooks: number
  annotationsCount: number
  shelvesCount: number
  readingSessionsCount: number
  vocabularyCount: number
  opdsCatalogsCount: number
  encryptedBytes: number
}

export interface BackupRestoreSummary {
  scope: BackupScope
  mode: RestoreMode
  booksRestored: number
  binariesRestored: number
  annotationsRestored: number
  shelvesRestored: number
  readingSessionsRestored: number
  vocabularyRestored: number
  opdsCatalogsRestored: number
  opdsCatalogsRejected: number
  folderBooksNeedingRelink: number
}

export class BackupDecryptionError extends Error {
  constructor(
    message = 'Unable to decrypt backup. Check your passphrase or verify the file has not been modified.',
  ) {
    super(message)
    this.name = 'BackupDecryptionError'
  }
}

export class BackupFormatError extends Error {
  constructor(message = 'Invalid or unsupported Sanctum encrypted backup file.') {
    super(message)
    this.name = 'BackupFormatError'
  }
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

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(binary.length))
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength))
  copy.set(bytes)
  return copy.buffer
}

async function deriveNonExtractableAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const passBytes = strToU8(passphrase)
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(passBytes),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false, // Non-extractable key per Web Crypto security invariant.
    usage,
  )
}

export async function encryptBackupPayload(
  payload: BackupPayload,
  passphrase: string,
  iterationsOverride?: number,
): Promise<SanctumEncryptedArchive> {
  if (!passphrase || passphrase.length < 1) {
    throw new Error('Passphrase is required to encrypt backup.')
  }
  const iterations = iterationsOverride ?? DEFAULT_PBKDF2_ITERATIONS
  if (iterations < MIN_PBKDF2_ITERATIONS || iterations > MAX_PBKDF2_ITERATIONS) {
    throw new Error('PBKDF2 iterations out of allowed bounds.')
  }

  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES))
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES))
  crypto.getRandomValues(salt)
  crypto.getRandomValues(iv)

  const key = await deriveNonExtractableAesKey(passphrase, salt, iterations, [
    'encrypt',
  ])
  const jsonBytes = strToU8(JSON.stringify(payload))
  const compressed = gzipSync(jsonBytes, { level: 6 })
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(compressed),
    ),
  )

  return {
    magic: BACKUP_MAGIC,
    version: BACKUP_VERSION,
    createdAt: Date.now(),
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations,
      saltB64: bytesToBase64(salt),
    },
    cipher: {
      name: 'AES-GCM',
      ivB64: bytesToBase64(iv),
    },
    scope: payload.scope,
    ciphertextB64: bytesToBase64(ciphertext),
  }
}

export function validateArchiveEnvelope(raw: unknown): SanctumEncryptedArchive {
  if (!raw || typeof raw !== 'object') {
    throw new BackupFormatError('Backup file is not a valid JSON object.')
  }
  const obj = raw as Partial<SanctumEncryptedArchive>
  if (obj.magic !== BACKUP_MAGIC) {
    throw new BackupFormatError('Unrecognized backup magic header.')
  }
  if (obj.version !== BACKUP_VERSION) {
    throw new BackupFormatError(`Unsupported backup version: ${String(obj.version)}.`)
  }
  if (
    !obj.kdf ||
    obj.kdf.name !== 'PBKDF2' ||
    obj.kdf.hash !== 'SHA-256' ||
    typeof obj.kdf.iterations !== 'number' ||
    !Number.isFinite(obj.kdf.iterations) ||
    obj.kdf.iterations < MIN_PBKDF2_ITERATIONS ||
    obj.kdf.iterations > MAX_PBKDF2_ITERATIONS ||
    typeof obj.kdf.saltB64 !== 'string'
  ) {
    throw new BackupFormatError('Invalid backup key derivation metadata.')
  }
  if (
    !obj.cipher ||
    obj.cipher.name !== 'AES-GCM' ||
    typeof obj.cipher.ivB64 !== 'string'
  ) {
    throw new BackupFormatError('Invalid backup cipher metadata.')
  }
  if (
    obj.scope !== 'full' &&
    obj.scope !== 'metadata-and-notes' &&
    obj.scope !== 'notes-only'
  ) {
    throw new BackupFormatError('Invalid backup scope.')
  }
  if (typeof obj.ciphertextB64 !== 'string' || obj.ciphertextB64.length === 0) {
    throw new BackupFormatError('Backup ciphertext payload is missing.')
  }
  return obj as SanctumEncryptedArchive
}

export function sanitizeRestoredBook(book: BookRecord): BookRecord {
  const safeCover =
    typeof book.coverDataUrl === 'string' &&
    book.coverDataUrl.toLowerCase().startsWith('data:image/')
      ? book.coverDataUrl
      : null
  return {
    ...book,
    title: sanitizeText(book.title) || 'Untitled Book',
    author: sanitizeText(book.author) || 'Unknown Author',
    fileName: sanitizeText(book.fileName) || 'book',
    seriesName: book.seriesName ? sanitizeText(book.seriesName) : undefined,
    description: book.description ? sanitizeText(book.description) : undefined,
    tags: book.tags
      ?.map((tag) => sanitizeText(tag))
      .filter(Boolean),
    coverDataUrl: safeCover,
  }
}

export function sanitizeRestoredShelf(shelf: ShelfRecord): ShelfRecord {
  return {
    ...shelf,
    name: sanitizeText(shelf.name) || 'Shelf',
  }
}

export function sanitizeRestoredAnnotation(
  ann: AnnotationRecord,
): AnnotationRecord {
  return {
    ...ann,
    chapterTitle: ann.chapterTitle ? sanitizeText(ann.chapterTitle) : undefined,
    quote: sanitizeText(ann.quote),
    note: ann.note !== undefined ? sanitizeText(ann.note) : undefined,
  }
}

export function sanitizeRestoredVocabularyCard(
  card: VocabularyCardRecord,
): VocabularyCardRecord {
  const cleanWord = sanitizeText(card.word).trim()
  const cleanNormalized = sanitizeText(card.normalizedWord || cleanWord)
    .trim()
    .toLowerCase()
  return {
    ...card,
    word: cleanWord,
    normalizedWord: cleanNormalized,
    definition: sanitizeText(card.definition).trim(),
    partOfSpeech: card.partOfSpeech
      ? sanitizeText(card.partOfSpeech).trim()
      : undefined,
    contextSentence: card.contextSentence
      ? sanitizeText(card.contextSentence).trim()
      : undefined,
    bookTitle: card.bookTitle ? sanitizeText(card.bookTitle).trim() : undefined,
    repetitions: Number.isFinite(card.repetitions) ? Math.max(0, Math.floor(card.repetitions)) : 0,
    intervalDays: Number.isFinite(card.intervalDays) ? Math.max(0, Math.round(card.intervalDays)) : 0,
    easeFactor: Number.isFinite(card.easeFactor) ? Math.max(1.3, card.easeFactor) : 2.5,
    lapses: Number.isFinite(card.lapses) ? Math.max(0, Math.floor(card.lapses)) : 0,
    nextReviewAt: Number.isFinite(card.nextReviewAt) ? card.nextReviewAt : Date.now(),
  }
}

export function sanitizeRestoredOpdsCatalog(
  catalog: OpdsCatalogRecord,
): OpdsCatalogRecord | null {
  if (!catalog || typeof catalog.url !== 'string') return null
  let validatedUrl: string
  try {
    validatedUrl = validateCatalogUrl(catalog.url)
  } catch {
    return null
  }
  const kind = catalog.kind === 'gutendex' ? 'gutendex' : 'opds'
  return {
    ...catalog,
    name: sanitizeText(catalog.name).trim() || 'Custom Catalog',
    description: catalog.description
      ? sanitizeText(catalog.description).trim()
      : undefined,
    url: validatedUrl,
    kind,
    isBuiltIn: false,
  }
}

export async function decryptBackupArchive(
  archive: SanctumEncryptedArchive,
  passphrase: string,
): Promise<BackupPayload> {
  if (!passphrase) {
    throw new BackupDecryptionError('Enter the backup passphrase to decrypt.')
  }
  const salt = base64ToBytes(archive.kdf.saltB64)
  const iv = base64ToBytes(archive.cipher.ivB64)
  const ciphertext = base64ToBytes(archive.ciphertextB64)

  const key = await deriveNonExtractableAesKey(
    passphrase,
    salt,
    archive.kdf.iterations,
    ['decrypt'],
  )

  let plaintextCompressed: Uint8Array
  try {
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext),
    )
    plaintextCompressed = new Uint8Array(decryptedBuffer)
  } catch {
    throw new BackupDecryptionError()
  }

  let parsed: unknown
  try {
    const jsonBytes = gunzipSync(plaintextCompressed)
    parsed = JSON.parse(strFromU8(jsonBytes))
  } catch {
    throw new BackupFormatError('Decrypted backup payload is corrupted.')
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new BackupFormatError('Decrypted backup payload is invalid.')
  }

  return parsed as BackupPayload
}

export async function createEncryptedBackup(
  passphrase: string,
  options: {
    scope: BackupScope
    includeBinaries: boolean
    iterationsOverride?: number
    onProgress?: (msg: string) => void
  },
): Promise<{ blob: Blob; filename: string; stats: BackupExportStats }> {
  const { scope, includeBinaries, iterationsOverride, onProgress } = options
  onProgress?.('Collecting local Sanctum data…')

  const [
    books,
    shelves,
    progressMap,
    annotations,
    readingSessions,
    vocabulary,
    opdsCatalogs,
    readerPreferences,
  ] = await Promise.all([
    listBooks(),
    listShelves(),
    getAllProgress(),
    listAllAnnotations(),
    listReadingSessions(),
    listVocabularyCards(),
    listOpdsCatalogs(),
    getReaderPreferences(),
  ])

  let payload: BackupPayload
  let binariesCount = 0
  let skippedFolderBooks = 0

  if (scope === 'notes-only') {
    payload = {
      version: BACKUP_VERSION,
      scope,
      exportedAt: Date.now(),
      bookDescriptors: books.map((book) => ({
        id: book.id,
        title: book.title,
        author: book.author,
        sha256: book.sha256,
      })),
      annotations,
      vocabulary,
    }
  } else {
    const binaries: BackupBinaryEntry[] = []
    if (includeBinaries && scope === 'full') {
      for (let i = 0; i < books.length; i += 1) {
        const book = books[i]
        if (book.storageType === 'folder') {
          skippedFolderBooks += 1
          continue
        }
        onProgress?.(`Reading book binary ${i + 1} of ${books.length}…`)
        const binaryBlob = await binaryStorage.read(book.id)
        if (!binaryBlob) continue
        const bytes = new Uint8Array(await binaryBlob.arrayBuffer())
        binaries.push({
          bookId: book.id,
          mimeType: book.mimeType || binaryBlob.type || 'application/octet-stream',
          dataB64: bytesToBase64(bytes),
        })
        binariesCount += 1
      }
    }

    payload = {
      version: BACKUP_VERSION,
      scope,
      exportedAt: Date.now(),
      books,
      shelves,
      progress: Array.from(progressMap.values()),
      annotations,
      readingSessions,
      vocabulary,
      opdsCatalogs,
      readerPreferences,
      binaries: binaries.length > 0 ? binaries : undefined,
    }
  }

  onProgress?.('Compressing & encrypting (PBKDF2 + AES-256-GCM)…')
  const archive = await encryptBackupPayload(
    payload,
    passphrase,
    iterationsOverride,
  )
  const serialized = JSON.stringify(archive)
  const blob = new Blob([serialized], { type: 'application/octet-stream' })
  const dateStamp = new Date().toISOString().slice(0, 10)
  const filename = `sanctum-backup-${scope}-${dateStamp}.sanctum`

  return {
    blob,
    filename,
    stats: {
      scope,
      booksCount:
        scope === 'notes-only'
          ? (payload.bookDescriptors?.length ?? 0)
          : books.length,
      binariesCount,
      skippedFolderBooks,
      annotationsCount: annotations.length,
      shelvesCount: scope === 'notes-only' ? 0 : shelves.length,
      readingSessionsCount: scope === 'notes-only' ? 0 : readingSessions.length,
      vocabularyCount: vocabulary.length,
      opdsCatalogsCount: scope === 'notes-only' ? 0 : opdsCatalogs.length,
      encryptedBytes: blob.size,
    },
  }
}

export async function restoreEncryptedBackup(
  file: File | Blob,
  passphrase: string,
  options: {
    mode: RestoreMode
    onProgress?: (msg: string) => void
  },
): Promise<BackupRestoreSummary> {
  const { mode, onProgress } = options
  onProgress?.('Reading encrypted archive…')

  let parsedEnvelope: unknown
  try {
    const rawText = await file.text()
    parsedEnvelope = JSON.parse(rawText)
  } catch {
    throw new BackupFormatError('File could not be read as a Sanctum backup archive.')
  }

  const envelope = validateArchiveEnvelope(parsedEnvelope)
  onProgress?.('Deriving key & authenticating archive…')
  const payload = await decryptBackupArchive(envelope, passphrase)

  // All decryption & validation succeeded — safe to mutate IndexedDB/OPFS now.
  if (mode === 'replace') {
    onProgress?.('Replacing local library data (preserving OCR packs)…')
    await binaryStorage.clearAllBooks()
    await clearLibraryDataForRestore()
  }

  const existingBooks = mode === 'merge' ? await listBooks() : []
  const existingBooksById = new Map(existingBooks.map((b) => [b.id, b]))
  const existingShelves = mode === 'merge' ? await listShelves() : []
  const existingShelfIds = new Set(existingShelves.map((s) => s.id))
  const existingProgress = mode === 'merge' ? await getAllProgress() : new Map<string, ReadingProgress>()
  const existingAnnotations = mode === 'merge' ? await listAllAnnotations() : []
  const existingAnnById = new Map(existingAnnotations.map((a) => [a.id, a]))
  const existingSessions = mode === 'merge' ? await listReadingSessions() : []
  const existingSessionIds = new Set(existingSessions.map((s) => s.id))
  const existingVocab = mode === 'merge' ? await listVocabularyCards() : []
  const existingVocabById = new Map(existingVocab.map((v) => [v.id, v]))
  const existingCatalogs = mode === 'merge' ? await listOpdsCatalogs() : []
  const existingCatalogIds = new Set(existingCatalogs.map((c) => c.id))

  let booksRestored = 0
  let binariesRestored = 0
  let annotationsRestored = 0
  let shelvesRestored = 0
  let readingSessionsRestored = 0
  let vocabularyRestored = 0
  let opdsCatalogsRestored = 0
  let opdsCatalogsRejected = 0
  let folderBooksNeedingRelink = 0

  if (payload.scope !== 'notes-only') {
    for (const shelf of payload.shelves ?? []) {
      if (!shelf?.id) continue
      if (mode === 'replace' || !existingShelfIds.has(shelf.id)) {
        await saveShelf(sanitizeRestoredShelf(shelf))
        shelvesRestored += 1
      }
    }

    for (const rawBook of payload.books ?? []) {
      if (!rawBook?.id || !rawBook.sha256) continue
      const safeBook = sanitizeRestoredBook(rawBook)
      if (safeBook.storageType === 'folder') {
        folderBooksNeedingRelink += 1
      }
      if (mode === 'replace' || !existingBooksById.has(safeBook.id)) {
        await saveBook(safeBook)
        booksRestored += 1
      }
    }

    for (const bin of payload.binaries ?? []) {
      if (!bin?.bookId || !bin.dataB64 || bin.bookId.startsWith('ocr-model-')) {
        continue
      }
      const bytes = base64ToBytes(bin.dataB64)
      const blob = new Blob([bytes], {
        type: bin.mimeType || 'application/octet-stream',
      })
      if (mode === 'replace') {
        await binaryStorage.save(bin.bookId, blob)
        binariesRestored += 1
      } else {
        const existing = await binaryStorage.read(bin.bookId)
        if (!existing) {
          await binaryStorage.save(bin.bookId, blob)
          binariesRestored += 1
        }
      }
    }

    for (const prog of payload.progress ?? []) {
      if (!prog?.bookId) continue
      const current = existingProgress.get(prog.bookId)
      if (!current || (prog.updatedAt ?? 0) > (current.updatedAt ?? 0)) {
        await saveProgress(prog)
      }
    }

    for (const session of payload.readingSessions ?? []) {
      if (!session?.id || !session.bookId) continue
      if (mode === 'replace' || !existingSessionIds.has(session.id)) {
        await saveReadingSession(session)
        readingSessionsRestored += 1
      }
    }

    if (payload.readerPreferences && mode === 'replace') {
      await saveReaderPreferences(payload.readerPreferences)
    }

    for (const rawCatalog of payload.opdsCatalogs ?? []) {
      if (!rawCatalog?.id) continue
      const safeCatalog = sanitizeRestoredOpdsCatalog(rawCatalog)
      if (!safeCatalog) {
        opdsCatalogsRejected += 1
        continue
      }
      if (mode === 'replace' || !existingCatalogIds.has(safeCatalog.id)) {
        await saveOpdsCatalog(safeCatalog)
        opdsCatalogsRestored += 1
      }
    }
  }

  for (const rawCard of payload.vocabulary ?? []) {
    if (!rawCard?.id || !rawCard.word) continue
    const safeCard = sanitizeRestoredVocabularyCard(rawCard)
    if (!safeCard.word || !safeCard.definition) continue
    const current = existingVocabById.get(safeCard.id)
    if (!current || (safeCard.updatedAt ?? 0) > (current.updatedAt ?? 0)) {
      await saveVocabularyCard(safeCard)
      vocabularyRestored += 1
    }
  }

  for (const rawAnn of payload.annotations ?? []) {
    if (!rawAnn?.id || !rawAnn.bookId) continue
    const safeAnn = sanitizeRestoredAnnotation(rawAnn)
    const current = existingAnnById.get(safeAnn.id)
    if (!current || (safeAnn.updatedAt ?? 0) > (current.updatedAt ?? 0)) {
      await saveAnnotation(safeAnn)
      annotationsRestored += 1
    }
  }

  return {
    scope: payload.scope,
    mode,
    booksRestored,
    binariesRestored,
    annotationsRestored,
    shelvesRestored,
    readingSessionsRestored,
    vocabularyRestored,
    opdsCatalogsRestored,
    opdsCatalogsRejected,
    folderBooksNeedingRelink,
  }
}
