import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ReadingSessionRecord } from '../types/analytics'
import {
  DEFAULT_READER_PREFERENCES,
  type AnnotationRecord,
  type BookBlobRecord,
  type BookMetadataPatch,
  type BookRecord,
  type MountedFolderRecord,
  type ReaderPreferences,
  type ReadingProgress,
  type SearchIndexEntry,
  type SettingRecord,
  type ShelfRecord,
} from '../types/book'
import type {
  OpdsCatalogRecord,
  VocabularyCardRecord,
} from '../types/study'

export const DB_NAME = 'sanctum-db'
export const DB_VERSION = 6
export const OCR_MODEL_BLOB_PREFIX = 'ocr-model-'
const READER_PREFS_KEY = 'readerPreferences'

export interface SanctumDbSchema extends DBSchema {
  books: {
    key: string
    value: BookRecord
    indexes: {
      'by-hash': string
      'by-folderId': string
    }
  }
  progress: {
    key: string
    value: ReadingProgress
  }
  annotations: {
    key: string
    value: AnnotationRecord
    indexes: {
      'by-bookId': string
    }
  }
  settings: {
    key: string
    value: SettingRecord
  }
  bookBlobs: {
    key: string
    value: BookBlobRecord
  }
  mountedFolders: {
    key: string
    value: MountedFolderRecord
  }
  shelves: {
    key: string
    value: ShelfRecord
  }
  searchIndex: {
    key: string
    value: SearchIndexEntry
  }
  readingSessions: {
    key: string
    value: ReadingSessionRecord
    indexes: {
      'by-bookId': string
      'by-dayKey': string
    }
  }
  vocabulary: {
    key: string
    value: VocabularyCardRecord
    indexes: {
      'by-bookId': string
      'by-nextReviewAt': number
      'by-normalizedWord': string
    }
  }
  opdsCatalogs: {
    key: string
    value: OpdsCatalogRecord
  }
}

let dbPromise: Promise<IDBPDatabase<SanctumDbSchema>> | null = null

export function getDb(): Promise<IDBPDatabase<SanctumDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<SanctumDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        if (oldVersion < 1) {
          if (!db.objectStoreNames.contains('books')) {
            const booksStore = db.createObjectStore('books', { keyPath: 'id' })
            booksStore.createIndex('by-hash', 'sha256', { unique: true })
          }
          if (!db.objectStoreNames.contains('progress')) {
            db.createObjectStore('progress', { keyPath: 'bookId' })
          }
          if (!db.objectStoreNames.contains('annotations')) {
            const annotationsStore = db.createObjectStore('annotations', {
              keyPath: 'id',
            })
            annotationsStore.createIndex('by-bookId', 'bookId', {
              unique: false,
            })
          }
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings', { keyPath: 'key' })
          }
          if (!db.objectStoreNames.contains('bookBlobs')) {
            db.createObjectStore('bookBlobs', { keyPath: 'bookId' })
          }
        }
        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains('mountedFolders')) {
            db.createObjectStore('mountedFolders', { keyPath: 'id' })
          }
        }
        if (oldVersion < 3) {
          if (!db.objectStoreNames.contains('shelves')) {
            db.createObjectStore('shelves', { keyPath: 'id' })
          }
          if (db.objectStoreNames.contains('books')) {
            const booksStore = transaction.objectStore('books')
            if (!booksStore.indexNames.contains('by-folderId')) {
              booksStore.createIndex('by-folderId', 'folderId', {
                unique: false,
              })
            }
          }
        }
        if (oldVersion < 4) {
          if (!db.objectStoreNames.contains('searchIndex')) {
            db.createObjectStore('searchIndex', { keyPath: 'bookId' })
          }
        }
        if (oldVersion < 5) {
          if (!db.objectStoreNames.contains('readingSessions')) {
            const sessionsStore = db.createObjectStore('readingSessions', {
              keyPath: 'id',
            })
            sessionsStore.createIndex('by-bookId', 'bookId', { unique: false })
            sessionsStore.createIndex('by-dayKey', 'dayKey', { unique: false })
          }
        }
        if (oldVersion < 6) {
          if (!db.objectStoreNames.contains('vocabulary')) {
            const vocabStore = db.createObjectStore('vocabulary', {
              keyPath: 'id',
            })
            vocabStore.createIndex('by-bookId', 'bookId', { unique: false })
            vocabStore.createIndex('by-nextReviewAt', 'nextReviewAt', {
              unique: false,
            })
            vocabStore.createIndex('by-normalizedWord', 'normalizedWord', {
              unique: false,
            })
          }
          if (!db.objectStoreNames.contains('opdsCatalogs')) {
            db.createObjectStore('opdsCatalogs', { keyPath: 'id' })
          }
        }
      },
    }).catch((err: unknown) => {
      dbPromise = null
      throw err
    })
  }
  return dbPromise
}

export async function listBooks(): Promise<BookRecord[]> {
  const db = await getDb()
  const books = await db.getAll('books')
  return books.sort(
    (a, b) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt),
  )
}

export async function listBooksByFolder(
  folderId: string,
): Promise<BookRecord[]> {
  const db = await getDb()
  const books = await db.getAllFromIndex('books', 'by-folderId', folderId)
  return books.filter((book) => book.storageType === 'folder')
}

export async function getBook(id: string): Promise<BookRecord | undefined> {
  const db = await getDb()
  return db.get('books', id)
}

export async function getBookByHash(
  sha256: string,
): Promise<BookRecord | undefined> {
  const db = await getDb()
  return db.getFromIndex('books', 'by-hash', sha256)
}

export async function saveBook(book: BookRecord): Promise<void> {
  const db = await getDb()
  await db.put('books', book)
}

export async function updateBookMetadata(
  bookId: string,
  patch: BookMetadataPatch,
): Promise<BookRecord | undefined> {
  const db = await getDb()
  const existing = await db.get('books', bookId)
  if (!existing) return undefined

  const updated: BookRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    sha256: existing.sha256,
  }

  if (patch.status === 'finished' && !updated.finishedAt) {
    updated.finishedAt = Date.now()
  } else if (patch.status && patch.status !== 'finished') {
    delete updated.finishedAt
  }

  await db.put('books', updated)
  return updated
}

export async function updateBookLastOpened(bookId: string): Promise<void> {
  const db = await getDb()
  const existing = await db.get('books', bookId)
  if (!existing) return
  await db.put('books', { ...existing, lastOpenedAt: Date.now() })
}

export async function deleteBookRecords(bookId: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(
    [
      'books',
      'progress',
      'annotations',
      'bookBlobs',
      'searchIndex',
      'readingSessions',
    ],
    'readwrite',
  )
  await tx.objectStore('books').delete(bookId)
  await tx.objectStore('progress').delete(bookId)
  await tx.objectStore('bookBlobs').delete(bookId)
  await tx.objectStore('searchIndex').delete(bookId)

  const annotationsIndex = tx.objectStore('annotations').index('by-bookId')
  let cursor = await annotationsIndex.openCursor(bookId)
  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }

  const sessionsIndex = tx.objectStore('readingSessions').index('by-bookId')
  let sessionCursor = await sessionsIndex.openCursor(bookId)
  while (sessionCursor) {
    await sessionCursor.delete()
    sessionCursor = await sessionCursor.continue()
  }

  await tx.done
}

export async function listAnnotationsByBook(
  bookId: string,
): Promise<AnnotationRecord[]> {
  const db = await getDb()
  const items = await db.getAllFromIndex('annotations', 'by-bookId', bookId)
  return items.sort((a, b) => b.createdAt - a.createdAt)
}

export async function listAllAnnotations(): Promise<AnnotationRecord[]> {
  const db = await getDb()
  const items = await db.getAll('annotations')
  return items.sort((a, b) => b.createdAt - a.createdAt)
}

export async function saveAnnotation(
  annotation: AnnotationRecord,
): Promise<void> {
  const db = await getDb()
  await db.put('annotations', annotation)
}

export async function deleteAnnotationRecord(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('annotations', id)
}

export async function getSearchIndex(
  bookId: string,
): Promise<SearchIndexEntry | undefined> {
  const db = await getDb()
  return db.get('searchIndex', bookId)
}

export async function saveSearchIndex(entry: SearchIndexEntry): Promise<void> {
  const db = await getDb()
  await db.put('searchIndex', entry)
}

export async function listAllSearchIndexes(): Promise<SearchIndexEntry[]> {
  const db = await getDb()
  return db.getAll('searchIndex')
}

export async function deleteSearchIndex(bookId: string): Promise<void> {
  const db = await getDb()
  await db.delete('searchIndex', bookId)
}

export async function saveReadingSession(
  session: ReadingSessionRecord,
): Promise<void> {
  const db = await getDb()
  await db.put('readingSessions', session)
}

export async function listReadingSessions(): Promise<ReadingSessionRecord[]> {
  const db = await getDb()
  const sessions = await db.getAll('readingSessions')
  return sessions.sort((a, b) => b.startedAt - a.startedAt)
}

export async function listReadingSessionsByBook(
  bookId: string,
): Promise<ReadingSessionRecord[]> {
  const db = await getDb()
  const sessions = await db.getAllFromIndex('readingSessions', 'by-bookId', bookId)
  return sessions.sort((a, b) => b.startedAt - a.startedAt)
}

export async function listVocabularyCards(): Promise<VocabularyCardRecord[]> {
  const db = await getDb()
  const cards = await db.getAll('vocabulary')
  return cards.sort((a, b) => a.nextReviewAt - b.nextReviewAt)
}

export async function listVocabularyByBook(
  bookId: string,
): Promise<VocabularyCardRecord[]> {
  const db = await getDb()
  const cards = await db.getAllFromIndex('vocabulary', 'by-bookId', bookId)
  return cards.sort((a, b) => b.createdAt - a.createdAt)
}

export async function saveVocabularyCard(
  card: VocabularyCardRecord,
): Promise<void> {
  const db = await getDb()
  await db.put('vocabulary', card)
}

export async function deleteVocabularyCard(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('vocabulary', id)
}

export async function listOpdsCatalogs(): Promise<OpdsCatalogRecord[]> {
  const db = await getDb()
  const catalogs = await db.getAll('opdsCatalogs')
  return catalogs.sort((a, b) => a.createdAt - b.createdAt)
}

export async function saveOpdsCatalog(
  catalog: OpdsCatalogRecord,
): Promise<void> {
  const db = await getDb()
  await db.put('opdsCatalogs', catalog)
}

export async function deleteOpdsCatalog(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('opdsCatalogs', id)
}

export async function listShelves(): Promise<ShelfRecord[]> {
  const db = await getDb()
  const shelves = await db.getAll('shelves')
  return shelves.sort((a, b) => a.name.localeCompare(b.name))
}

export async function saveShelf(shelf: ShelfRecord): Promise<void> {
  const db = await getDb()
  await db.put('shelves', shelf)
}

export async function deleteShelf(shelfId: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['shelves', 'books'], 'readwrite')
  await tx.objectStore('shelves').delete(shelfId)

  const booksStore = tx.objectStore('books')
  let cursor = await booksStore.openCursor()
  while (cursor) {
    const book = cursor.value
    if (book.shelves && book.shelves.includes(shelfId)) {
      const nextShelves = book.shelves.filter((id) => id !== shelfId)
      await cursor.update({ ...book, shelves: nextShelves })
    }
    cursor = await cursor.continue()
  }

  await tx.done
}

export async function listMountedFolders(): Promise<MountedFolderRecord[]> {
  const db = await getDb()
  const folders = await db.getAll('mountedFolders')
  return folders.sort((a, b) => a.mountedAt - b.mountedAt)
}

export async function getMountedFolder(
  folderId: string,
): Promise<MountedFolderRecord | undefined> {
  const db = await getDb()
  return db.get('mountedFolders', folderId)
}

export async function saveMountedFolder(
  folder: MountedFolderRecord,
): Promise<void> {
  const db = await getDb()
  await db.put('mountedFolders', folder)
}

export async function updateMountedFolderCount(
  folderId: string,
  bookCount: number,
  lastScannedAt?: number,
): Promise<void> {
  const db = await getDb()
  const existing = await db.get('mountedFolders', folderId)
  if (!existing) return
  await db.put('mountedFolders', {
    ...existing,
    bookCount,
    lastScannedAt: lastScannedAt ?? existing.lastScannedAt,
  })
}

export async function deleteMountedFolderRecords(
  folderId: string,
): Promise<number> {
  const db = await getDb()
  const tx = db.transaction(
    [
      'mountedFolders',
      'books',
      'progress',
      'annotations',
      'bookBlobs',
      'searchIndex',
      'readingSessions',
    ],
    'readwrite',
  )

  const booksStore = tx.objectStore('books')
  const folderIndex = booksStore.index('by-folderId')
  const matchingBooks = await folderIndex.getAll(folderId)
  const linkedBooks = matchingBooks.filter(
    (book) => book.storageType === 'folder',
  )

  const annotationsIndex = tx.objectStore('annotations').index('by-bookId')
  const sessionsIndex = tx.objectStore('readingSessions').index('by-bookId')
  for (const book of linkedBooks) {
    await booksStore.delete(book.id)
    await tx.objectStore('progress').delete(book.id)
    await tx.objectStore('bookBlobs').delete(book.id)
    await tx.objectStore('searchIndex').delete(book.id)

    let cursor = await annotationsIndex.openCursor(book.id)
    while (cursor) {
      await cursor.delete()
      cursor = await cursor.continue()
    }

    let sessionCursor = await sessionsIndex.openCursor(book.id)
    while (sessionCursor) {
      await sessionCursor.delete()
      sessionCursor = await sessionCursor.continue()
    }
  }

  await tx.objectStore('mountedFolders').delete(folderId)
  await tx.done
  return linkedBooks.length
}

export async function getProgress(
  bookId: string,
): Promise<ReadingProgress | undefined> {
  const db = await getDb()
  return db.get('progress', bookId)
}

export async function saveProgress(progress: ReadingProgress): Promise<void> {
  const db = await getDb()
  await db.put('progress', progress)
}

export async function getAllProgress(): Promise<Map<string, ReadingProgress>> {
  const db = await getDb()
  const items = await db.getAll('progress')
  return new Map(items.map((item) => [item.bookId, item]))
}

export async function getSetting<T>(key: string): Promise<T | undefined> {
  const db = await getDb()
  const record = await db.get('settings', key)
  return record?.value as T | undefined
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const db = await getDb()
  await db.put('settings', { key, value })
}

export async function getReaderPreferences(): Promise<ReaderPreferences> {
  const saved = await getSetting<Partial<ReaderPreferences>>(READER_PREFS_KEY)
  if (!saved || typeof saved !== 'object') {
    return { ...DEFAULT_READER_PREFERENCES }
  }
  return {
    ...DEFAULT_READER_PREFERENCES,
    ...saved,
    fontSize: clampNumber(
      saved.fontSize,
      80,
      180,
      DEFAULT_READER_PREFERENCES.fontSize,
    ),
    lineHeight: clampNumber(
      saved.lineHeight,
      1.2,
      2.2,
      DEFAULT_READER_PREFERENCES.lineHeight,
    ),
    maxWidth: clampNumber(
      saved.maxWidth,
      560,
      1040,
      DEFAULT_READER_PREFERENCES.maxWidth,
    ),
  }
}

export async function saveReaderPreferences(
  prefs: ReaderPreferences,
): Promise<void> {
  await setSetting(READER_PREFS_KEY, prefs)
}

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

export async function putFallbackBlob(
  bookId: string,
  blob: Blob,
): Promise<void> {
  const db = await getDb()
  await db.put('bookBlobs', { bookId, blob, updatedAt: Date.now() })
}

export async function getFallbackBlob(
  bookId: string,
): Promise<Blob | undefined> {
  const db = await getDb()
  const record = await db.get('bookBlobs', bookId)
  return record?.blob
}

export async function deleteFallbackBlob(bookId: string): Promise<void> {
  const db = await getDb()
  await db.delete('bookBlobs', bookId)
}

/**
 * Lists only book binary IDs in IndexedDB bookBlobs, excluding offline OCR
 * model packs stored under the ocr-model- prefix.
 */
export async function listBookFallbackBlobIds(): Promise<string[]> {
  const db = await getDb()
  const keys = await db.getAllKeys('bookBlobs')
  return keys.filter((key) => !key.startsWith(OCR_MODEL_BLOB_PREFIX))
}

/**
 * Clears all book binaries from IndexedDB bookBlobs while preserving offline
 * Tesseract OCR language packs (keys prefixed with ocr-model-).
 */
export async function clearBookFallbackBlobs(): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('bookBlobs', 'readwrite')
  let cursor = await tx.store.openCursor()
  while (cursor) {
    if (!cursor.key.startsWith(OCR_MODEL_BLOB_PREFIX)) {
      await cursor.delete()
    }
    cursor = await cursor.continue()
  }
  await tx.done
}

/**
 * Clears app data stores before a full backup replace restore while preserving
 * offline OCR language pack entries (ocr-model- prefix in bookBlobs and
 * ocrModelsIndex in settings).
 */
export async function clearLibraryDataForRestore(): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(
    [
      'books',
      'progress',
      'annotations',
      'bookBlobs',
      'searchIndex',
      'shelves',
      'mountedFolders',
      'readingSessions',
      'vocabulary',
      'opdsCatalogs',
    ],
    'readwrite',
  )
  await tx.objectStore('books').clear()
  await tx.objectStore('progress').clear()
  await tx.objectStore('annotations').clear()
  await tx.objectStore('searchIndex').clear()
  await tx.objectStore('shelves').clear()
  await tx.objectStore('mountedFolders').clear()
  await tx.objectStore('readingSessions').clear()
  await tx.objectStore('vocabulary').clear()
  await tx.objectStore('opdsCatalogs').clear()

  let blobCursor = await tx.objectStore('bookBlobs').openCursor()
  while (blobCursor) {
    if (!blobCursor.key.startsWith(OCR_MODEL_BLOB_PREFIX)) {
      await blobCursor.delete()
    }
    blobCursor = await blobCursor.continue()
  }
  await tx.done
}
