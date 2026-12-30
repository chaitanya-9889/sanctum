import { sanitizeText } from '../security/sanitizer'
import type {
  BookFormat,
  BookRecord,
  FolderScanResult,
  ImportItemResult,
  MountedFolderRecord,
} from '../types/book'
import type { FsaDirectoryHandle, FsaWindow } from '../types/fsa'
import { getBookFormat, validateAndExtractBook } from './bookImporter'
import {
  deleteBookRecords,
  deleteMountedFolderRecords,
  getMountedFolder,
  listBooksByFolder,
  saveBook,
  saveMountedFolder,
} from './db'

export class FolderPermissionError extends Error {
  readonly folderId: string
  readonly folderName: string
  readonly state: PermissionState

  constructor(folderId: string, folderName: string, state: PermissionState) {
    super(
      `Read access to folder "${folderName}" is required (permission: ${state}).`,
    )
    this.name = 'FolderPermissionError'
    this.folderId = folderId
    this.folderName = folderName
    this.state = state
  }
}

export class FolderFileMissingError extends Error {
  readonly relativePath: string
  readonly folderName: string

  constructor(relativePath: string, folderName: string) {
    super(
      `File "${relativePath}" was not found in folder "${folderName}". It may have been moved or deleted on disk.`,
    )
    this.name = 'FolderFileMissingError'
    this.relativePath = relativePath
    this.folderName = folderName
  }
}

export class FolderNotFoundError extends Error {
  readonly folderId: string

  constructor(folderId: string) {
    super('The linked folder record could not be found in Sanctum.')
    this.name = 'FolderNotFoundError'
    this.folderId = folderId
  }
}

export interface DiscoveredFolderFile {
  file: File
  relativePath: string
  format: BookFormat
}

export function isFolderMountSupported(): boolean {
  if (typeof window === 'undefined') return false
  return typeof (window as FsaWindow).showDirectoryPicker === 'function'
}

function getHandleEntriesIterator(
  dirHandle: FsaDirectoryHandle,
): AsyncIterableIterator<FileSystemHandle> | null {
  if (typeof dirHandle.values === 'function') {
    return dirHandle.values()
  }
  if (typeof dirHandle.entries === 'function') {
    const entries = dirHandle.entries()
    const mapped: AsyncIterableIterator<FileSystemHandle> = {
      [Symbol.asyncIterator]() {
        return mapped
      },
      async next() {
        const result = await entries.next()
        if (result.done) {
          return { done: true, value: undefined }
        }
        return { done: false, value: result.value[1] }
      },
    }
    return mapped
  }
  return null
}

/**
 * Recursively scans a FileSystemDirectoryHandle for supported e-book formats
 * and returns live File references paired with normalized forward-slash relative paths.
 */
export async function scanDirectoryForBooks(
  dirHandle: FileSystemDirectoryHandle,
  prefix = '',
): Promise<DiscoveredFolderFile[]> {
  const discovered: DiscoveredFolderFile[] = []
  const iterator = getHandleEntriesIterator(dirHandle as FsaDirectoryHandle)
  if (!iterator) {
    throw new Error(
      'Directory iteration is not supported by this browser handle.',
    )
  }

  for await (const entry of iterator) {
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.kind === 'directory') {
      const subFiles = await scanDirectoryForBooks(
        entry as FileSystemDirectoryHandle,
        relPath,
      )
      discovered.push(...subFiles)
    } else if (entry.kind === 'file') {
      const format = getBookFormat(entry.name)
      if (!format) continue
      const file = await (entry as FileSystemFileHandle).getFile()
      discovered.push({
        file,
        relativePath: relPath,
        format,
      })
    }
  }

  discovered.sort((a, b) => a.relativePath.localeCompare(b.relativePath))
  return discovered
}

async function verifyFolderPermission(
  handle: FileSystemDirectoryHandle,
  request: boolean,
): Promise<PermissionState> {
  const fsaHandle = handle as FsaDirectoryHandle
  if (typeof fsaHandle.queryPermission !== 'function') {
    return 'granted'
  }
  const current = await fsaHandle.queryPermission({ mode: 'read' })
  if (current === 'granted') {
    return 'granted'
  }
  if (request && typeof fsaHandle.requestPermission === 'function') {
    return fsaHandle.requestPermission({ mode: 'read' })
  }
  return current
}

async function syncFolderBooks(
  folder: MountedFolderRecord,
  onProgress?: (current: number, total: number, fileName: string) => void,
): Promise<FolderScanResult> {
  const discovered = await scanDirectoryForBooks(folder.handle)
  const existingBooks = await listBooksByFolder(folder.id)
  const existingByPath = new Map<string, BookRecord>()
  for (const book of existingBooks) {
    if (book.relativePath) {
      existingByPath.set(book.relativePath, book)
    }
  }

  const foundPaths = new Set<string>(discovered.map((item) => item.relativePath))
  let removedCount = 0
  for (const existing of existingBooks) {
    if (!existing.relativePath || !foundPaths.has(existing.relativePath)) {
      await deleteBookRecords(existing.id)
      removedCount += 1
    }
  }

  const added: BookRecord[] = []
  const duplicates: string[] = []
  const drmSkipped: string[] = []
  const unsupported: string[] = []
  const errors: Array<{ fileName: string; message: string }> = []
  const items: ImportItemResult[] = []
  const seenHashes = new Set<string>()

  for (let i = 0; i < discovered.length; i += 1) {
    const entry = discovered[i]
    const safeLabel = sanitizeText(entry.relativePath) || entry.file.name
    onProgress?.(i + 1, discovered.length, safeLabel)

    const existing = existingByPath.get(entry.relativePath)
    if (existing && existing.fileSize === entry.file.size) {
      seenHashes.add(existing.sha256)
      continue
    }

    // If a file at the same path changed size, replace its stale record cleanly.
    if (existing) {
      await deleteBookRecords(existing.id)
      removedCount += 1
    }

    try {
      const outcome = await validateAndExtractBook(
        entry.file,
        seenHashes,
        entry.relativePath,
      )
      if (!outcome.ok) {
        items.push(outcome.item)
        if (outcome.item.status === 'duplicate') duplicates.push(safeLabel)
        else if (outcome.item.status === 'drm') drmSkipped.push(safeLabel)
        else if (outcome.item.status === 'unsupported')
          unsupported.push(safeLabel)
        else errors.push({ fileName: safeLabel, message: outcome.item.message })
        continue
      }

      // Zero-copy link: store metadata only, never duplicate binary into OPFS/bookBlobs.
      const record: BookRecord = {
        id: crypto.randomUUID(),
        sha256: outcome.sha256,
        title: outcome.metadata.title,
        author: outcome.metadata.author,
        format: outcome.format,
        fileSize: entry.file.size,
        fileName: sanitizeText(entry.file.name) || outcome.safeName,
        mimeType: outcome.mimeType,
        coverDataUrl: outcome.metadata.coverDataUrl,
        status: 'want_to_read',
        addedAt: Date.now(),
        lastOpenedAt: null,
        storageType: 'folder',
        folderId: folder.id,
        relativePath: entry.relativePath,
        estimatedMinutes: outcome.metadata.estimatedMinutes,
      }

      await saveBook(record)
      seenHashes.add(outcome.sha256)
      added.push(record)
      items.push({
        fileName: safeLabel,
        status: 'imported',
        message: `Linked "${record.title}" from ${folder.name}.`,
        book: record,
      })
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error scanning file.'
      errors.push({ fileName: safeLabel, message })
      items.push({
        fileName: safeLabel,
        status: 'error',
        message,
      })
    }
  }

  const remainingBooks = await listBooksByFolder(folder.id)
  const updatedFolder: MountedFolderRecord = {
    ...folder,
    lastScannedAt: Date.now(),
    bookCount: remainingBooks.length,
  }
  await saveMountedFolder(updatedFolder)

  return {
    folder: updatedFolder,
    added,
    removedCount,
    imported: added,
    duplicates,
    drmSkipped,
    unsupported,
    errors,
    items,
  }
}

/**
 * Prompts the user to pick a local directory in read-only mode, stores the handle
 * in sanctum-db mountedFolders, and indexes supported books without copying binaries.
 * Returns null if the user cancels the picker dialog.
 */
export async function mountLocalFolder(
  onProgress?: (current: number, total: number, fileName: string) => void,
): Promise<FolderScanResult | null> {
  if (!isFolderMountSupported()) {
    throw new Error(
      'Local folder mounting requires a browser with File System Access API support (Chromium desktop).',
    )
  }

  const picker = (window as FsaWindow).showDirectoryPicker!
  let dirHandle: FsaDirectoryHandle
  try {
    dirHandle = await picker({ mode: 'read' })
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null
    }
    throw err
  }

  const now = Date.now()
  const folder: MountedFolderRecord = {
    id: crypto.randomUUID(),
    name: sanitizeText(dirHandle.name) || 'Local Folder',
    handle: dirHandle,
    mountedAt: now,
    lastScannedAt: now,
    bookCount: 0,
  }

  await saveMountedFolder(folder)
  try {
    return await syncFolderBooks(folder, onProgress)
  } catch (err: unknown) {
    await deleteMountedFolderRecords(folder.id).catch(() => undefined)
    throw err
  }
}

/**
 * Re-authorizes read permission (if needed) and rescans a previously mounted folder,
 * linking newly added books and pruning records whose disk files are gone.
 */
export async function rescanMountedFolder(
  folderId: string,
  onProgress?: (current: number, total: number, fileName: string) => void,
): Promise<FolderScanResult> {
  const folder = await getMountedFolder(folderId)
  if (!folder) {
    throw new FolderNotFoundError(folderId)
  }

  const permission = await verifyFolderPermission(folder.handle, true)
  if (permission !== 'granted') {
    throw new FolderPermissionError(folder.id, folder.name, permission)
  }

  return syncFolderBooks(folder, onProgress)
}

/**
 * Unmounts a folder by deleting its IndexedDB handle and linked library entries.
 * Never modifies or deletes files on disk.
 */
export async function unmountLocalFolder(folderId: string): Promise<number> {
  return deleteMountedFolderRecords(folderId)
}

/**
 * Reads a zero-copy book file directly from its mounted local folder.
 * Call with requestPermission: true strictly from a user click handler.
 */
export async function readMountedBookFile(
  book: BookRecord,
  options?: { requestPermission?: boolean },
): Promise<File> {
  if (!book.folderId || !book.relativePath) {
    throw new FolderFileMissingError(book.fileName, 'unknown folder')
  }

  const folder = await getMountedFolder(book.folderId)
  if (!folder) {
    throw new FolderNotFoundError(book.folderId)
  }

  const permission = await verifyFolderPermission(
    folder.handle,
    options?.requestPermission ?? false,
  )
  if (permission !== 'granted') {
    throw new FolderPermissionError(folder.id, folder.name, permission)
  }

  const segments = book.relativePath.split('/').filter(Boolean)
  if (segments.length === 0) {
    throw new FolderFileMissingError(book.relativePath, folder.name)
  }

  try {
    let currentDir = folder.handle
    for (let i = 0; i < segments.length - 1; i += 1) {
      currentDir = await currentDir.getDirectoryHandle(segments[i])
    }
    const fileHandle = await currentDir.getFileHandle(
      segments[segments.length - 1],
    )
    return await fileHandle.getFile()
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'NotFoundError') {
      throw new FolderFileMissingError(book.relativePath, folder.name)
    }
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      throw new FolderPermissionError(folder.id, folder.name, 'prompt')
    }
    throw err
  }
}
