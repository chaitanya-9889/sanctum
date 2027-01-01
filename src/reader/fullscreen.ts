interface FullscreenDocument extends Document {
  webkitFullscreenEnabled?: boolean
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void
}

function getFullscreenDoc(): FullscreenDocument | null {
  if (typeof document === 'undefined') return null
  return document as FullscreenDocument
}

/**
 * Checks whether the Fullscreen API (standard or webkit-prefixed) is available
 * and enabled in the current browser environment.
 */
export function isFullscreenSupported(): boolean {
  const doc = getFullscreenDoc()
  if (!doc) return false
  const root = doc.documentElement as FullscreenElement | null
  if (!root) return false

  if (
    doc.fullscreenEnabled === true &&
    typeof root.requestFullscreen === 'function'
  ) {
    return true
  }
  if (
    doc.webkitFullscreenEnabled === true &&
    typeof root.webkitRequestFullscreen === 'function'
  ) {
    return true
  }
  return false
}

/**
 * Returns the currently fullscreened element (standard or webkit-prefixed),
 * or null if the document is not in fullscreen mode.
 */
export function getFullscreenElement(): Element | null {
  const doc = getFullscreenDoc()
  if (!doc) return null
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null
}

/**
 * Requests fullscreen for the given element (defaults to document.documentElement).
 * Swallows NotAllowedError and unsupported errors, returning false instead of throwing.
 */
export async function enterFullscreen(el?: HTMLElement): Promise<boolean> {
  if (!isFullscreenSupported()) return false
  const doc = getFullscreenDoc()
  const target = (el ?? doc?.documentElement) as FullscreenElement | undefined
  if (!target) return false

  try {
    if (typeof target.requestFullscreen === 'function') {
      await target.requestFullscreen()
      return true
    }
    if (typeof target.webkitRequestFullscreen === 'function') {
      await target.webkitRequestFullscreen()
      return true
    }
  } catch {
    return false
  }
  return false
}

/**
 * Exits fullscreen mode if currently active. Swallows browser rejections and
 * returns false when nothing was exited or exit failed.
 */
export async function exitFullscreen(): Promise<boolean> {
  const doc = getFullscreenDoc()
  if (!doc || !getFullscreenElement()) return false

  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen()
      return true
    }
    if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen()
      return true
    }
  } catch {
    return false
  }
  return false
}

/**
 * Toggles fullscreen state on the given element (defaults to document.documentElement).
 */
export async function toggleFullscreen(el?: HTMLElement): Promise<boolean> {
  return getFullscreenElement() ? exitFullscreen() : enterFullscreen(el)
}

/**
 * Subscribes to both standard and webkit-prefixed fullscreenchange events.
 * Returns a cleanup function that removes both listeners.
 */
export function subscribeFullscreenChange(
  cb: (isFullscreen: boolean) => void,
): () => void {
  const doc = getFullscreenDoc()
  if (!doc) return () => undefined

  const handler = () => {
    cb(getFullscreenElement() !== null)
  }

  doc.addEventListener('fullscreenchange', handler)
  doc.addEventListener('webkitfullscreenchange', handler)
  return () => {
    doc.removeEventListener('fullscreenchange', handler)
    doc.removeEventListener('webkitfullscreenchange', handler)
  }
}
