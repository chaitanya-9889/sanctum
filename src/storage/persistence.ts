import type { StorageStatus } from '../types/book'
import { getActiveStorageBackend } from './opfs'

export async function requestStoragePersistence(): Promise<StorageStatus> {
  const backend = await getActiveStorageBackend()
  let persisted = false
  let usage = 0
  let quota = 0

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted()
      }
      if (!persisted && typeof navigator.storage.persist === 'function') {
        persisted = await navigator.storage.persist()
      }
    } catch (err: unknown) {
      console.warn('Unable to request persistent storage:', err)
    }

    try {
      if (typeof navigator.storage.estimate === 'function') {
        const estimate = await navigator.storage.estimate()
        usage = estimate.usage ?? 0
        quota = estimate.quota ?? 0
      }
    } catch (err: unknown) {
      console.warn('Unable to estimate storage quota:', err)
    }
  }

  return { usage, quota, persisted, backend }
}

export async function getStorageEstimate(): Promise<StorageStatus> {
  const backend = await getActiveStorageBackend()
  let persisted = false
  let usage = 0
  let quota = 0

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted()
      }
    } catch {
      persisted = false
    }

    try {
      if (typeof navigator.storage.estimate === 'function') {
        const estimate = await navigator.storage.estimate()
        usage = estimate.usage ?? 0
        quota = estimate.quota ?? 0
      }
    } catch {
      usage = 0
      quota = 0
    }
  }

  return { usage, quota, persisted, backend }
}
