export const TRANSPARENT_VISUAL_CLASS = 'sanctum-transparent-visual'

const SAMPLE_SIZE = 48
const ALPHA_THRESHOLD = 245
const MIN_TRANSPARENT_RATIO = 0.08
const MIN_SVG_DIMENSION = 32

function isOpaqueBackgroundColor(value: string | null | undefined): boolean {
  if (!value) return false
  const normalized = value.trim().toLowerCase()
  if (
    normalized === 'transparent' ||
    normalized === 'none' ||
    normalized === ''
  ) {
    return false
  }
  const rgbaMatch = normalized.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)$/)
  if (rgbaMatch) {
    return Number.parseFloat(rgbaMatch[1]) >= 0.9
  }
  return true
}

function hasOpaqueInlineSvgBackground(svg: SVGElement): boolean {
  const inlineBg = svg.style?.backgroundColor || svg.style?.background
  if (isOpaqueBackgroundColor(inlineBg)) {
    return true
  }
  const viewBox = svg.getAttribute('viewBox')?.trim().split(/\s+/)
  const firstRect = svg.querySelector(':scope > rect')
  if (firstRect && viewBox && viewBox.length === 4) {
    const fill = firstRect.getAttribute('fill')
    const w = firstRect.getAttribute('width')
    const h = firstRect.getAttribute('height')
    if (
      (w === '100%' || w === viewBox[2]) &&
      (h === '100%' || h === viewBox[3]) &&
      isOpaqueBackgroundColor(fill)
    ) {
      return true
    }
  }
  return false
}

function detectImageTransparency(img: HTMLImageElement): boolean {
  if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) {
    return false
  }
  try {
    const canvas = document.createElement('canvas')
    canvas.width = SAMPLE_SIZE
    canvas.height = SAMPLE_SIZE
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return false

    ctx.clearRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    const { data } = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)

    let transparentPixels = 0
    const totalPixels = SAMPLE_SIZE * SAMPLE_SIZE
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < ALPHA_THRESHOLD) {
        transparentPixels += 1
      }
    }
    return transparentPixels / totalPixels >= MIN_TRANSPARENT_RATIO
  } catch {
    // Tainted or unsupported canvases safely default to leaving the image untouched.
    return false
  }
}

function classifyImage(img: HTMLImageElement): void {
  if (detectImageTransparency(img)) {
    img.classList.add(TRANSPARENT_VISUAL_CLASS)
  } else {
    img.classList.remove(TRANSPARENT_VISUAL_CLASS)
  }
}

function classifyInlineSvg(svg: SVGElement): void {
  const rect = svg.getBoundingClientRect()
  const attrW = Number.parseFloat(svg.getAttribute('width') ?? '')
  const attrH = Number.parseFloat(svg.getAttribute('height') ?? '')
  const width = rect.width || (Number.isFinite(attrW) ? attrW : 0)
  const height = rect.height || (Number.isFinite(attrH) ? attrH : 0)

  if (width < MIN_SVG_DIMENSION && height < MIN_SVG_DIMENSION) {
    svg.classList.remove(TRANSPARENT_VISUAL_CLASS)
    return
  }

  if (hasOpaqueInlineSvgBackground(svg)) {
    svg.classList.remove(TRANSPARENT_VISUAL_CLASS)
  } else {
    svg.classList.add(TRANSPARENT_VISUAL_CLASS)
  }
}

export function clearVisualSafeDarkMode(doc: Document): void {
  for (const el of Array.from(
    doc.querySelectorAll(`.${TRANSPARENT_VISUAL_CLASS}`),
  )) {
    el.classList.remove(TRANSPARENT_VISUAL_CLASS)
  }
}

/**
 * Classifies transparent <img> diagrams/equations and non-opaque inline <svg>
 * visuals with .sanctum-transparent-visual so dark/midnight themes place a soft
 * light matte behind them without inverting photographs.
 * Returns a cleanup callback detaching any pending image load listeners.
 */
export function applyVisualSafeDarkMode(
  doc: Document,
  enabled: boolean,
): () => void {
  if (!enabled) {
    clearVisualSafeDarkMode(doc)
    return () => undefined
  }

  const pendingListeners: Array<{
    img: HTMLImageElement
    handler: () => void
  }> = []

  for (const img of Array.from(doc.querySelectorAll('img'))) {
    if (img.complete && img.naturalWidth > 0) {
      classifyImage(img)
    } else {
      const handler = () => {
        classifyImage(img)
      }
      img.addEventListener('load', handler, { once: true })
      pendingListeners.push({ img, handler })
    }
  }

  for (const svg of Array.from(doc.querySelectorAll('svg'))) {
    if (svg.closest('svg') !== svg) continue
    classifyInlineSvg(svg)
  }

  return () => {
    for (const { img, handler } of pendingListeners) {
      img.removeEventListener('load', handler)
    }
  }
}
