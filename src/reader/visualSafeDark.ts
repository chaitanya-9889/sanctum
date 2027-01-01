import type { AppThemeId } from '../theme/appThemes'
import type { ReaderPreferences } from '../types/book'
import { isDarkReaderTheme, resolveEffectiveReaderTheme } from './readerStyles'

export const TRANSPARENT_VISUAL_CLASS = 'sanctum-transparent-visual'

const ORIG_COLOR_ATTR = 'data-sanctum-orig-color'
const ORIG_COLOR_PRIO_ATTR = 'data-sanctum-orig-color-prio'
const ORIG_BG_ATTR = 'data-sanctum-orig-bg'
const ORIG_BG_PRIO_ATTR = 'data-sanctum-orig-bg-prio'
const ORIG_HTML_COLOR_ATTR = 'data-sanctum-orig-attr-color'
const ORIG_HTML_BGCOLOR_ATTR = 'data-sanctum-orig-attr-bgcolor'
const ORIG_HTML_TEXT_ATTR = 'data-sanctum-orig-attr-text'

const NAMED_COLORS: Readonly<Record<string, [number, number, number]>> = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  darkgray: [169, 169, 169],
  darkgrey: [169, 169, 169],
  dimgray: [105, 105, 105],
  dimgrey: [105, 105, 105],
  lightgray: [211, 211, 211],
  lightgrey: [211, 211, 211],
  silver: [192, 192, 192],
  whitesmoke: [245, 245, 245],
  ivory: [255, 255, 240],
  beige: [245, 245, 220],
  linen: [250, 240, 230],
  cornsilk: [255, 248, 220],
  aliceblue: [240, 248, 255],
  ghostwhite: [248, 248, 255],
  snow: [255, 250, 250],
  lightyellow: [255, 255, 224],
  yellow: [255, 255, 0],
  navy: [0, 0, 128],
  darkblue: [0, 0, 139],
  blue: [0, 0, 255],
  maroon: [128, 0, 0],
  darkred: [139, 0, 0],
  darkgreen: [0, 100, 0],
  green: [0, 128, 0],
  indigo: [75, 0, 130],
  purple: [128, 0, 128],
  brown: [165, 42, 42],
}

const SKIP_CONTRAST_TAGS = new Set(['IMG', 'PICTURE', 'VIDEO', 'CANVAS', 'MARK', 'SVG'])

function parseColorToRgba(raw: string | null | undefined): [number, number, number, number] | null {
  if (!raw) return null
  const value = raw.trim().toLowerCase()
  if (
    !value ||
    value === 'transparent' ||
    value === 'inherit' ||
    value === 'initial' ||
    value === 'unset' ||
    value === 'currentcolor' ||
    value === 'none'
  ) {
    return null
  }

  const named = NAMED_COLORS[value]
  if (named) return [named[0], named[1], named[2], 1]

  if (value.startsWith('#')) {
    const hex = value.slice(1)
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0] + hex[0], 16)
      const g = Number.parseInt(hex[1] + hex[1], 16)
      const b = Number.parseInt(hex[2] + hex[2], 16)
      const a = hex.length === 4 ? Number.parseInt(hex[3] + hex[3], 16) / 255 : 1
      if ([r, g, b, a].some((n) => Number.isNaN(n))) return null
      return [r, g, b, a]
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16)
      const g = Number.parseInt(hex.slice(2, 4), 16)
      const b = Number.parseInt(hex.slice(4, 6), 16)
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1
      if ([r, g, b, a].some((n) => Number.isNaN(n))) return null
      return [r, g, b, a]
    }
    return null
  }

  const rgbMatch = /^rgba?\(\s*([^)]+)\s*\)$/.exec(value)
  if (rgbMatch) {
    const parts = rgbMatch[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean)
    if (parts.length < 3) return null
    const parseChannel = (token: string): number =>
      token.endsWith('%')
        ? (Number.parseFloat(token) / 100) * 255
        : Number.parseFloat(token)
    const r = parseChannel(parts[0])
    const g = parseChannel(parts[1])
    const b = parseChannel(parts[2])
    const a = parts[3] !== undefined ? Number.parseFloat(parts[3]) : 1
    if ([r, g, b, a].some((n) => !Number.isFinite(n))) return null
    return [r, g, b, a]
  }

  return null
}

function computeRelativeLuminance(r: number, g: number, b: number): number {
  const linearize = (channel: number): number => {
    const s = Math.min(255, Math.max(0, channel)) / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

function isDarkColor(raw: string | null | undefined): boolean {
  const rgba = parseColorToRgba(raw)
  if (!rgba || rgba[3] < 0.2) return false
  return computeRelativeLuminance(rgba[0], rgba[1], rgba[2]) < 0.35
}

function isBrightColor(raw: string | null | undefined): boolean {
  const rgba = parseColorToRgba(raw)
  if (!rgba || rgba[3] < 0.2) return false
  return computeRelativeLuminance(rgba[0], rgba[1], rgba[2]) > 0.45
}

function restoreSavedContrastOverrides(doc: Document): void {
  for (const el of Array.from(
    doc.querySelectorAll(
      `[${ORIG_COLOR_ATTR}], [${ORIG_BG_ATTR}], [${ORIG_HTML_COLOR_ATTR}], [${ORIG_HTML_BGCOLOR_ATTR}], [${ORIG_HTML_TEXT_ATTR}]`,
    ),
  )) {
    const htmlEl = el as HTMLElement
    if (el.hasAttribute(ORIG_COLOR_ATTR)) {
      const orig = el.getAttribute(ORIG_COLOR_ATTR) ?? ''
      const prio = el.getAttribute(ORIG_COLOR_PRIO_ATTR) ?? ''
      if (orig) htmlEl.style.setProperty('color', orig, prio)
      el.removeAttribute(ORIG_COLOR_ATTR)
      el.removeAttribute(ORIG_COLOR_PRIO_ATTR)
    }
    if (el.hasAttribute(ORIG_BG_ATTR)) {
      const orig = el.getAttribute(ORIG_BG_ATTR) ?? ''
      const prio = el.getAttribute(ORIG_BG_PRIO_ATTR) ?? ''
      if (orig) htmlEl.style.setProperty('background-color', orig, prio)
      el.removeAttribute(ORIG_BG_ATTR)
      el.removeAttribute(ORIG_BG_PRIO_ATTR)
    }
    if (el.hasAttribute(ORIG_HTML_COLOR_ATTR)) {
      el.setAttribute('color', el.getAttribute(ORIG_HTML_COLOR_ATTR) ?? '')
      el.removeAttribute(ORIG_HTML_COLOR_ATTR)
    }
    if (el.hasAttribute(ORIG_HTML_BGCOLOR_ATTR)) {
      el.setAttribute('bgcolor', el.getAttribute(ORIG_HTML_BGCOLOR_ATTR) ?? '')
      el.removeAttribute(ORIG_HTML_BGCOLOR_ATTR)
    }
    if (el.hasAttribute(ORIG_HTML_TEXT_ATTR)) {
      el.setAttribute('text', el.getAttribute(ORIG_HTML_TEXT_ATTR) ?? '')
      el.removeAttribute(ORIG_HTML_TEXT_ATTR)
    }
  }
}

/**
 * Neutralizes publisher inline !important text/background colors and legacy
 * HTML color/bgcolor/text attributes that would otherwise break legibility on
 * Dark and Midnight themes. Originals are preserved and restored cleanly when
 * switching back to Light or Sepia themes.
 */
export function enforceThemeContrast(
  doc: Document,
  preferences: ReaderPreferences,
  appThemeId?: AppThemeId,
): void {
  restoreSavedContrastOverrides(doc)

  const effectiveTheme = appThemeId
    ? resolveEffectiveReaderTheme(preferences, appThemeId)
    : preferences.theme
  const isDark = isDarkReaderTheme(effectiveTheme)
  if (!isDark) return

  const nodes = doc.querySelectorAll(
    '[style], [color], [bgcolor], body[text]',
  )
  for (const el of Array.from(nodes)) {
    const tagName = el.tagName.toUpperCase()
    if (SKIP_CONTRAST_TAGS.has(tagName)) continue
    if (el.classList.contains(TRANSPARENT_VISUAL_CLASS)) continue
    if (el.closest('svg')) continue

    const htmlEl = el as HTMLElement
    if (htmlEl.style) {
      const inlineColor = htmlEl.style.getPropertyValue('color')
      if (inlineColor && isDarkColor(inlineColor)) {
        el.setAttribute(ORIG_COLOR_ATTR, inlineColor)
        el.setAttribute(
          ORIG_COLOR_PRIO_ATTR,
          htmlEl.style.getPropertyPriority('color'),
        )
        htmlEl.style.removeProperty('color')
      }

      const inlineBg = htmlEl.style.getPropertyValue('background-color')
      if (inlineBg && isBrightColor(inlineBg)) {
        el.setAttribute(ORIG_BG_ATTR, inlineBg)
        el.setAttribute(
          ORIG_BG_PRIO_ATTR,
          htmlEl.style.getPropertyPriority('background-color'),
        )
        htmlEl.style.removeProperty('background-color')
      }
    }

    const htmlColor = el.getAttribute('color')
    if (htmlColor && isDarkColor(htmlColor)) {
      el.setAttribute(ORIG_HTML_COLOR_ATTR, htmlColor)
      el.removeAttribute('color')
    }

    const htmlBgColor = el.getAttribute('bgcolor')
    if (htmlBgColor && isBrightColor(htmlBgColor)) {
      el.setAttribute(ORIG_HTML_BGCOLOR_ATTR, htmlBgColor)
      el.removeAttribute('bgcolor')
    }

    if (tagName === 'BODY') {
      const htmlText = el.getAttribute('text')
      if (htmlText && isDarkColor(htmlText)) {
        el.setAttribute(ORIG_HTML_TEXT_ATTR, htmlText)
        el.removeAttribute('text')
      }
    }
  }
}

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
