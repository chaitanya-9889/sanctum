import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  enterFullscreen,
  exitFullscreen,
  getFullscreenElement,
  isFullscreenSupported,
  subscribeFullscreenChange,
  toggleFullscreen,
} from './fullscreen'

type MutableDoc = Partial<{
  fullscreenEnabled: boolean
  webkitFullscreenEnabled: boolean
  fullscreenElement: Element | null
  webkitFullscreenElement: Element | null
  exitFullscreen: () => Promise<void>
  webkitExitFullscreen: () => Promise<void>
}>

type MutableRoot = Partial<{
  requestFullscreen: () => Promise<void>
  webkitRequestFullscreen: () => Promise<void>
}>

function defineProp<T extends object, K extends keyof T>(
  obj: T,
  key: K,
  value: T[K],
): () => void {
  const prev = Object.getOwnPropertyDescriptor(obj, key)
  Object.defineProperty(obj, key, {
    configurable: true,
    writable: true,
    value,
  })
  return () => {
    if (prev) {
      Object.defineProperty(obj, key, prev)
    } else {
      Reflect.deleteProperty(obj, key)
    }
  }
}

describe('fullscreen helper', () => {
  const restorers: Array<() => void> = []

  const track = <T extends object, K extends keyof T>(
    obj: T,
    key: K,
    value: T[K],
  ) => {
    restorers.push(defineProp(obj, key, value))
  }

  afterEach(() => {
    while (restorers.length > 0) {
      restorers.pop()?.()
    }
    vi.restoreAllMocks()
  })

  it('detects standard, webkit-prefixed, and unsupported fullscreen modes', () => {
    const doc = document as MutableDoc
    const root = document.documentElement as MutableRoot

    // Unsupported (iOS Safari simulation)
    track(doc, 'fullscreenEnabled', undefined)
    track(doc, 'webkitFullscreenEnabled', undefined)
    track(root, 'requestFullscreen', undefined)
    track(root, 'webkitRequestFullscreen', undefined)
    expect(isFullscreenSupported()).toBe(false)

    // Standard
    track(doc, 'fullscreenEnabled', true)
    track(root, 'requestFullscreen', vi.fn().mockResolvedValue(undefined))
    expect(isFullscreenSupported()).toBe(true)

    // Webkit-only
    track(doc, 'fullscreenEnabled', false)
    track(root, 'requestFullscreen', undefined)
    track(doc, 'webkitFullscreenEnabled', true)
    track(
      root,
      'webkitRequestFullscreen',
      vi.fn().mockResolvedValue(undefined),
    )
    expect(isFullscreenSupported()).toBe(true)
  })

  it('toggles between requestFullscreen and exitFullscreen', async () => {
    const doc = document as MutableDoc
    const root = document.documentElement as MutableRoot
    const requestFullscreen = vi.fn().mockResolvedValue(undefined)
    const exitFullscreenMock = vi.fn().mockResolvedValue(undefined)

    track(doc, 'fullscreenEnabled', true)
    track(doc, 'fullscreenElement', null)
    track(root, 'requestFullscreen', requestFullscreen)
    track(doc, 'exitFullscreen', exitFullscreenMock)

    expect(getFullscreenElement()).toBeNull()
    expect(await toggleFullscreen()).toBe(true)
    expect(requestFullscreen).toHaveBeenCalledTimes(1)
    expect(exitFullscreenMock).not.toHaveBeenCalled()

    // Simulate active fullscreen
    track(doc, 'fullscreenElement', document.documentElement)
    expect(getFullscreenElement()).toBe(document.documentElement)
    expect(await toggleFullscreen()).toBe(true)
    expect(exitFullscreenMock).toHaveBeenCalledTimes(1)
  })

  it('returns false gracefully when requestFullscreen or exitFullscreen rejects', async () => {
    const doc = document as MutableDoc
    const root = document.documentElement as MutableRoot
    const denied = new DOMException('User gesture required', 'NotAllowedError')

    track(doc, 'fullscreenEnabled', true)
    track(doc, 'fullscreenElement', null)
    track(root, 'requestFullscreen', vi.fn().mockRejectedValue(denied))
    track(doc, 'exitFullscreen', vi.fn().mockRejectedValue(denied))

    expect(await enterFullscreen()).toBe(false)

    track(doc, 'fullscreenElement', document.documentElement)
    expect(await exitFullscreen()).toBe(false)
  })

  it('fires subscribeFullscreenChange on fullscreenchange and cleans up on unsubscribe', () => {
    const doc = document as MutableDoc
    const listener = vi.fn()
    const unsubscribe = subscribeFullscreenChange(listener)

    track(doc, 'fullscreenElement', document.documentElement)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(listener).toHaveBeenNthCalledWith(1, true)

    track(doc, 'fullscreenElement', null)
    document.dispatchEvent(new Event('webkitfullscreenchange'))
    expect(listener).toHaveBeenNthCalledWith(2, false)

    unsubscribe()
    track(doc, 'fullscreenElement', document.documentElement)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
