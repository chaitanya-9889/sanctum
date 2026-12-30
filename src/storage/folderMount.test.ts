import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FsaWindow } from '../types/fsa'
import { isFolderMountSupported, scanDirectoryForBooks } from './folderMount'

function createMockFileHandle(name: string, content = 'sample'): FileSystemFileHandle {
  const file = new File([content], name)
  return {
    kind: 'file',
    name,
    getFile: vi.fn(async () => file),
    isSameEntry: vi.fn(async () => false),
  } as unknown as FileSystemFileHandle
}

function createMockDirectoryHandle(
  name: string,
  children: FileSystemHandle[],
): FileSystemDirectoryHandle {
  return {
    kind: 'directory',
    name,
    isSameEntry: vi.fn(async () => false),
    async *values() {
      for (const child of children) {
        yield child
      }
    },
  } as unknown as FileSystemDirectoryHandle
}

describe('isFolderMountSupported', () => {
  afterEach(() => {
    delete (window as FsaWindow).showDirectoryPicker
  })

  it('returns false when showDirectoryPicker is absent', () => {
    delete (window as FsaWindow).showDirectoryPicker
    expect(isFolderMountSupported()).toBe(false)
  })

  it('returns true when showDirectoryPicker is present', () => {
    ;(window as FsaWindow).showDirectoryPicker = vi.fn()
    expect(isFolderMountSupported()).toBe(true)
  })
})

describe('scanDirectoryForBooks', () => {
  it('recursively discovers supported books, skips unsupported files, and preserves relative paths', async () => {
    const root = createMockDirectoryHandle('Books', [
      createMockFileHandle('notes.txt', 'ignore me'),
      createMockFileHandle('root-guide.EPUB', 'epub-bytes'),
      createMockFileHandle('cover.png', 'img-bytes'),
      createMockDirectoryHandle('Data Science', [
        createMockFileHandle('linear-algebra.pdf', 'pdf-bytes'),
        createMockFileHandle('archive.zip', 'zip-bytes'),
        createMockDirectoryHandle('Deep Learning', [
          createMockFileHandle('transformers.azw3', 'azw3-bytes'),
          createMockFileHandle('papers.cbz', 'cbz-bytes'),
        ]),
      ]),
      createMockDirectoryHandle('Cybersecurity', [
        createMockFileHandle('red-team.mobi', 'mobi-bytes'),
        createMockFileHandle('threats.fb2', 'fb2-bytes'),
        createMockFileHandle('script.sh', 'echo hi'),
      ]),
    ])

    const discovered = await scanDirectoryForBooks(root)
    expect(
      discovered.map((entry) => ({
        relativePath: entry.relativePath,
        format: entry.format,
        fileName: entry.file.name,
      })),
    ).toEqual([
      {
        relativePath: 'Cybersecurity/red-team.mobi',
        format: 'mobi',
        fileName: 'red-team.mobi',
      },
      {
        relativePath: 'Cybersecurity/threats.fb2',
        format: 'fb2',
        fileName: 'threats.fb2',
      },
      {
        relativePath: 'Data Science/Deep Learning/papers.cbz',
        format: 'cbz',
        fileName: 'papers.cbz',
      },
      {
        relativePath: 'Data Science/Deep Learning/transformers.azw3',
        format: 'azw3',
        fileName: 'transformers.azw3',
      },
      {
        relativePath: 'Data Science/linear-algebra.pdf',
        format: 'pdf',
        fileName: 'linear-algebra.pdf',
      },
      {
        relativePath: 'root-guide.EPUB',
        format: 'epub',
        fileName: 'root-guide.EPUB',
      },
    ])
  })

  it('returns an empty list for directories with no supported files', async () => {
    const empty = createMockDirectoryHandle('Empty', [
      createMockFileHandle('readme.md', '# notes'),
    ])
    expect(await scanDirectoryForBooks(empty)).toEqual([])
  })
})
