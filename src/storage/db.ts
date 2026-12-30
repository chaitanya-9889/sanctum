import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  AnnotationRecord,
  BookBlobRecord,
  BookRecord,
  MountedFolderRecord,
  ReadingProgress,
  SettingRecord,
} from '../types/book'

export const DB_NAME = 'sanctum-db'
export const DB_VERSION = 2

export interface SanctumDbSchema extends DBSchema {
  books: {
    key: string
    value: BookRecord
    indexes: {
      'by-hash': string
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
}

let dbPromise: Promise<IDBPDatabase<SanctumDbSchema>> | null = null

export function getDb(): Promise<IDBPDatabase<SanctumDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<SanctumDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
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
  const all = await db.getAll('books')
  return all.filter(
    (book) => book.storageType === 'folder' && book.folderId === folderId,
  )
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

export async function updateBookLastOpened(bookId: string): Promise<void> {
  const db = await getDb()
  const existing = await db.get('books', bookId)
  if (!existing) return
  await db.put('books', { ...existing, lastOpenedAt: Date.now() })
}

export async function deleteBookRecords(bookId: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(
    ['books', 'progress', 'annotations', 'bookBlobs'],
    'readwrite',
  )
  await tx.objectStore('books').delete(bookId)
  await tx.objectStore('progress').delete(bookId)
  await tx.objectStore('bookBlobs').delete(bookId)

  const annotationsIndex = tx.objectStore('annotations').index('by-bookId')
  let cursor = await annotationsIndex.openCursor(bookId)
  while (cursor) {
    await cursor.delete()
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
    ['mountedFolders', 'books', 'progress', 'annotations', 'bookBlobs'],
    'readwrite',
  )

  const booksStore = tx.objectStore('books')
  const allBooks = await booksStore.getAll()
  const linkedBooks = allBooks.filter(
    (book) => book.storageType === 'folder' && book.folderId === folderId,
  )

  const annotationsIndex = tx.objectStore('annotations').index('by-bookId')
  for (const book of linkedBooks) {
    await booksStore.delete(book.id)
    await tx.objectStore('progress').delete(book.id)
    await tx.objectStore('bookBlobs').delete(book.id)

    let cursor = await annotationsIndex.openCursor(book.id)
    while (cursor) {
      await cursor.delete()
      cursor = await cursor.continue()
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
