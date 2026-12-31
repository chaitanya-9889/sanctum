import type { StorageBackend } from '../types/book'
import {
  clearBookFallbackBlobs,
  deleteFallbackBlob,
  getFallbackBlob,
  listBookFallbackBlobIds,
  OCR_MODEL_BLOB_PREFIX,
  putFallbackBlob,
} from './db'

const BOOKS_DIR_NAME = 'books'
const SAFE_BOOK_ID_PATTERN = /^[a-zA-Z0-9_-]+$/

function assertSafeBookId(bookId: string): string {
  if (!SAFE_BOOK_ID_PATTERN.test(bookId)) {
    throw new Error('Invalid book identifier for binary storage.')
  }
  return `${bookId}.bin`
}

let resolvedBackend: StorageBackend | null = null
let backendPromise: Promise<StorageBackend> | null = null
let cachedBooksDir: FileSystemDirectoryHandle | null = null

function isOpfsUnavailableError(error: unknown): boolean {
  if (error instanceof DOMException) {
    return (
      error.name === 'SecurityError' ||
      error.name === 'NotAllowedError' ||
      error.name === 'NotSupportedError' ||
      error.name === 'InvalidStateError'
    )
  }
  return false
}

async function resolveOpfsBooksDir(): Promise<FileSystemDirectoryHandle | null> {
  if (cachedBooksDir) return cachedBooksDir
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.getDirectory !== 'function'
  ) {
    return null
  }
  try {
    const root = await navigator.storage.getDirectory()
    const booksDir = await root.getDirectoryHandle(BOOKS_DIR_NAME, {
      create: true,
    })
    cachedBooksDir = booksDir
    return booksDir
  } catch (err: unknown) {
    if (isOpfsUnavailableError(err)) {
      console.warn('OPFS unavailable; falling back to IndexedDB bookBlobs.', err)
      return null
    }
    console.warn('Failed to initialize OPFS directory; using IndexedDB fallback.', err)
    return null
  }
}

export async function getActiveStorageBackend(): Promise<StorageBackend> {
  if (resolvedBackend) return resolvedBackend
  if (!backendPromise) {
    backendPromise = (async () => {
      const dir = await resolveOpfsBooksDir()
      resolvedBackend = dir ? 'opfs' : 'indexeddb'
      return resolvedBackend
    })()
  }
  return backendPromise
}

export interface BinaryStorage {
  getBackend(): Promise<StorageBackend>
  save(bookId: string, blob: Blob): Promise<StorageBackend>
  read(bookId: string): Promise<Blob | null>
  delete(bookId: string): Promise<void>
  listBookIds(): Promise<string[]>
  clearAllBooks(): Promise<void>
}

export const binaryStorage: BinaryStorage = {
  getBackend: getActiveStorageBackend,

  async save(bookId: string, blob: Blob): Promise<StorageBackend> {
    const fileName = assertSafeBookId(bookId)
    const backend = await getActiveStorageBackend()

    if (backend === 'opfs') {
      const dir = await resolveOpfsBooksDir()
      if (dir) {
        try {
          const handle = await dir.getFileHandle(fileName, { create: true })
          const writable = await handle.createWritable()
          await writable.write(blob)
          await writable.close()
          return 'opfs'
        } catch (err: unknown) {
          console.warn(
            'OPFS write failed; switching to IndexedDB bookBlobs fallback.',
            err,
          )
          // Drop the empty/partial file so it can't shadow the fallback copy.
          await dir.removeEntry(fileName).catch(() => undefined)
          cachedBooksDir = null
          resolvedBackend = 'indexeddb'
        }
      } else {
        resolvedBackend = 'indexeddb'
      }
    }

    await putFallbackBlob(bookId, blob)
    return 'indexeddb'
  },

  async read(bookId: string): Promise<Blob | null> {
    const fileName = assertSafeBookId(bookId)
    const backend = await getActiveStorageBackend()

    if (backend === 'opfs') {
      const dir = await resolveOpfsBooksDir()
      if (dir) {
        try {
          const handle = await dir.getFileHandle(fileName)
          const file = await handle.getFile()
          if (file.size > 0) return file
          // Empty leftover from a failed write: use the IndexedDB copy.
          return (await getFallbackBlob(bookId)) ?? null
        } catch (err: unknown) {
          if (err instanceof DOMException && err.name === 'NotFoundError') {
            // Check fallback store in case this book was saved prior to OPFS availability.
            const fallback = await getFallbackBlob(bookId)
            return fallback ?? null
          }
          console.warn('OPFS read failed; attempting IndexedDB fallback.', err)
        }
      }
    }

    const fallback = await getFallbackBlob(bookId)
    return fallback ?? null
  },

  async delete(bookId: string): Promise<void> {
    const fileName = assertSafeBookId(bookId)
    const dir = await resolveOpfsBooksDir()
    if (dir) {
      try {
        await dir.removeEntry(fileName)
      } catch (err: unknown) {
        if (!(err instanceof DOMException && err.name === 'NotFoundError')) {
          console.warn('OPFS delete warning:', err)
        }
      }
    }
    await deleteFallbackBlob(bookId)
  },

  async listBookIds(): Promise<string[]> {
    const ids = new Set<string>()
    const dir = await resolveOpfsBooksDir()
    if (dir) {
      try {
        for await (const [name] of dir.entries()) {
          if (name.endsWith('.bin') && !name.startsWith(OCR_MODEL_BLOB_PREFIX)) {
            ids.add(name.slice(0, -4))
          }
        }
      } catch {
        // Ignore OPFS iteration errors; fall back to IDB key listing.
      }
    }
    for (const id of await listBookFallbackBlobIds()) {
      if (!id.startsWith(OCR_MODEL_BLOB_PREFIX)) {
        ids.add(id)
      }
    }
    return Array.from(ids)
  },

  async clearAllBooks(): Promise<void> {
    const dir = await resolveOpfsBooksDir()
    if (dir) {
      try {
        const toRemove: string[] = []
        for await (const [name] of dir.entries()) {
          if (name.endsWith('.bin') && !name.startsWith(OCR_MODEL_BLOB_PREFIX)) {
            toRemove.push(name)
          }
        }
        for (const name of toRemove) {
          await dir.removeEntry(name).catch(() => undefined)
        }
      } catch {
        // Ignore OPFS cleanup errors; clear fallback blobs below.
      }
    }
    await clearBookFallbackBlobs()
  },
}
