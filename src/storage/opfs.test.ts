import { describe, expect, it, vi } from 'vitest'

const blobs = new Map<string, Blob>()
vi.mock('./db', () => ({
  putFallbackBlob: async (id: string, b: Blob) => void blobs.set(id, b),
  getFallbackBlob: async (id: string) => blobs.get(id),
  deleteFallbackBlob: async (id: string) => void blobs.delete(id),
}))

describe('binaryStorage without createWritable', () => {
  it('removes the empty OPFS file and keeps the fallback copy', async () => {
    const removeEntry = vi.fn(async () => undefined)
    const dir = { removeEntry, getFileHandle: async () => ({}) }
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { getDirectory: async () => ({ getDirectoryHandle: async () => dir }) },
    })
    const { binaryStorage } = await import('./opfs')
    const id = crypto.randomUUID()
    expect(await binaryStorage.save(id, new Blob(['book']))).toBe('indexeddb')
    expect(removeEntry).toHaveBeenCalledWith(expect.stringContaining(id))
    expect((await binaryStorage.read(id))?.size).toBe(4)
  })
})
