import type { CSSProperties } from 'react'
import type { AppThemeId } from '../theme/appThemes'
import { getBookInitials } from './metadataNormalize'

/**
 * Pure inline SVG / CSS decorative motifs for Sanctum's Library view across
 * Forest Study, Library Ember, Open Air, and Sakura. Zero external images or CDN URLs.
 * All decorative motifs use aria-hidden="true" and pointer-events-none.
 */

export function ThemeBrandLogo({
  themeId,
  className = 'h-9 w-9',
}: {
  themeId: AppThemeId
  className?: string
}) {
  if (themeId === 'ember') {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 pointer-events-none ${className}`}
      >
        <rect width="64" height="64" rx="16" fill="#221C16" />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="14.5"
          stroke="#382F25"
          strokeWidth="2"
        />
        <path
          d="M32 10C37 18 40 22 40 26.5C40 31 36.4 34 32 34C27.6 34 24 31 24 26.5C24 22 27 18 32 10Z"
          fill="#E0A458"
        />
        <path
          d="M32 19C34.2 22.8 35.4 24.8 35.4 26.8C35.4 29 33.9 30.5 32 30.5C30.1 30.5 28.6 29 28.6 26.8C28.6 24.8 29.8 22.8 32 19Z"
          fill="#F3EADB"
        />
        <rect x="22" y="36" width="20" height="19" rx="4" fill="#F3EADB" />
        <rect x="22" y="36" width="20" height="5" rx="2.5" fill="#E5D7C2" />
      </svg>
    )
  }

  if (themeId === 'meadow') {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 pointer-events-none ${className}`}
      >
        <rect width="64" height="64" rx="16" fill="#FFFFFF" />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="14.5"
          stroke="#DCE5D0"
          strokeWidth="2"
        />
        <circle cx="46" cy="18" r="5.5" fill="#F1C95C" />
        <path d="M11 49L29 20L47 49H11Z" fill="#4A6B33" />
        <path
          d="M23.2 29.3L29 20L34.8 29.3L31.7 27.6L29 30.5L26.3 27.6L23.2 29.3Z"
          fill="#FFFFFF"
        />
        <path d="M32 49L44 30L56 49H32Z" fill="#6D846C" />
        <path
          d="M39.9 36.5L44 30L48.1 36.5L45.9 35.3L44 37.3L42.1 35.3L39.9 36.5Z"
          fill="#FFFFFF"
        />
      </svg>
    )
  }

  if (themeId === 'sakura') {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 pointer-events-none ${className}`}
      >
        <rect width="64" height="64" rx="16" fill="#FFFFFF" />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="14.5"
          stroke="#F0DCE1"
          strokeWidth="2"
        />
        <circle cx="32" cy="19" r="9.5" fill="#E27A9B" />
        <circle cx="44.4" cy="28" r="9.5" fill="#E27A9B" />
        <circle cx="39.6" cy="42.5" r="9.5" fill="#E27A9B" />
        <circle cx="24.4" cy="42.5" r="9.5" fill="#E27A9B" />
        <circle cx="19.6" cy="28" r="9.5" fill="#E27A9B" />
        <circle cx="32" cy="32" r="6.5" fill="#A63A63" />
        <circle cx="32" cy="32" r="2.5" fill="#F8CAD7" />
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 pointer-events-none ${className}`}
    >
      <rect width="64" height="64" rx="16" fill="#18231E" />
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="14.5"
        stroke="#283830"
        strokeWidth="2"
      />
      <path
        d="M49 15C31 15 17 24.5 15 49C39.5 47 49 33 49 15Z"
        fill="#8BBF8C"
      />
      <path
        d="M17 47L42 22"
        stroke="#0F1714"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M27 37L27 29M33 31L40 31"
        stroke="#0F1714"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

type FireflyPath = 'a' | 'b' | 'c' | 'header'

type FireflyDepth = 'distant' | 'mid' | 'close'

interface FireflySpec {
  left: string
  top: string
  size: number
  path: FireflyPath
  driftDuration: string
  driftDelay: string
  glowDuration: string
  glowDelay: string
  depth?: FireflyDepth
  hideMobile?: boolean
}

const FIREFLY_PATH_CLASS: Record<FireflyPath, string> = {
  a: 'sanctum-firefly-path-a',
  b: 'sanctum-firefly-path-b',
  c: 'sanctum-firefly-path-c',
  header: 'sanctum-firefly-path-header',
}

const FIREFLY_DEPTH_OPACITY: Record<FireflyDepth, number> = {
  distant: 0.61,
  mid: 0.83,
  close: 1,
}

const FIREFLY_DEPTH_SHADOW: Partial<Record<FireflyDepth, string>> = {
  distant:
    '0 0 5px 1px rgba(232, 213, 142, 0.36), 0 0 11px 3px rgba(232, 213, 142, 0.14)',
  close:
    '0 0 9px 2.5px rgba(232, 213, 142, 0.62), 0 0 22px 6px rgba(232, 213, 142, 0.26)',
}

function FireflyDot({ dot }: { dot: FireflySpec }) {
  return (
    <span
      className={`sanctum-firefly-drift ${FIREFLY_PATH_CLASS[dot.path]}${dot.hideMobile ? ' hidden sm:block' : ''}`}
      style={{
        left: dot.left,
        top: dot.top,
        opacity: dot.depth ? FIREFLY_DEPTH_OPACITY[dot.depth] : undefined,
        animationDuration: dot.driftDuration,
        animationDelay: dot.driftDelay,
      }}
    >
      <span
        className="sanctum-firefly-core"
        style={{
          width: `${dot.size}px`,
          height: `${dot.size}px`,
          boxShadow: dot.depth ? FIREFLY_DEPTH_SHADOW[dot.depth] : undefined,
          animationDuration: dot.glowDuration,
          animationDelay: dot.glowDelay,
        }}
      />
    </span>
  )
}

const FIREFLIES: ReadonlyArray<FireflySpec> = [
  {
    left: '12%',
    top: '36%',
    size: 4,
    path: 'header',
    driftDuration: '11.2s',
    driftDelay: '-2.4s',
    glowDuration: '4.7s',
    glowDelay: '-1.3s',
  },
  {
    left: '29%',
    top: '68%',
    size: 3,
    path: 'header',
    driftDuration: '13.6s',
    driftDelay: '-7.1s',
    glowDuration: '5.9s',
    glowDelay: '-3.8s',
  },
  {
    left: '48%',
    top: '28%',
    size: 4,
    path: 'header',
    driftDuration: '10.4s',
    driftDelay: '-4.8s',
    glowDuration: '6.3s',
    glowDelay: '-0.9s',
  },
  {
    left: '67%',
    top: '62%',
    size: 3,
    path: 'header',
    driftDuration: '14.8s',
    driftDelay: '-9.3s',
    glowDuration: '4.3s',
    glowDelay: '-2.6s',
  },
  {
    left: '84%',
    top: '34%',
    size: 3.5,
    path: 'header',
    driftDuration: '12.1s',
    driftDelay: '-5.5s',
    glowDuration: '6.9s',
    glowDelay: '-4.1s',
  },
]

const BACKDROP_FIREFLIES: ReadonlyArray<FireflySpec> = [
  {
    left: '34%',
    top: '16%',
    size: 2.5,
    path: 'b',
    driftDuration: '15.7s',
    driftDelay: '-4.2s',
    glowDuration: '6.7s',
    glowDelay: '-2.8s',
    depth: 'distant',
  },
  {
    left: '73%',
    top: '22%',
    size: 3,
    path: 'c',
    driftDuration: '12.1s',
    driftDelay: '-9.4s',
    glowDuration: '5.3s',
    glowDelay: '-1.1s',
    depth: 'mid',
  },
  {
    left: '51%',
    top: '28%',
    size: 3,
    path: 'a',
    driftDuration: '14.3s',
    driftDelay: '-1.3s',
    glowDuration: '4.9s',
    glowDelay: '-3.6s',
    depth: 'mid',
    hideMobile: true,
  },
  {
    left: '19%',
    top: '35%',
    size: 2.5,
    path: 'c',
    driftDuration: '16.8s',
    driftDelay: '-11.6s',
    glowDuration: '7.3s',
    glowDelay: '-5.2s',
    depth: 'distant',
    hideMobile: true,
  },
  {
    left: '86%',
    top: '41%',
    size: 3,
    path: 'b',
    driftDuration: '10.9s',
    driftDelay: '-6.7s',
    glowDuration: '4.1s',
    glowDelay: '-0.9s',
    depth: 'mid',
  },
  {
    left: '41%',
    top: '47%',
    size: 3.5,
    path: 'a',
    driftDuration: '13.4s',
    driftDelay: '-8.1s',
    glowDuration: '6.1s',
    glowDelay: '-4.4s',
    depth: 'close',
  },
  {
    left: '62%',
    top: '53%',
    size: 2.5,
    path: 'c',
    driftDuration: '16.2s',
    driftDelay: '-13.7s',
    glowDuration: '7.6s',
    glowDelay: '-2.3s',
    depth: 'distant',
    hideMobile: true,
  },
  {
    left: '82%',
    top: '59%',
    size: 3.5,
    path: 'a',
    driftDuration: '11.6s',
    driftDelay: '-3.5s',
    glowDuration: '4.7s',
    glowDelay: '-1.9s',
    depth: 'close',
  },
  {
    left: '28%',
    top: '64%',
    size: 3,
    path: 'b',
    driftDuration: '14.9s',
    driftDelay: '-10.2s',
    glowDuration: '5.9s',
    glowDelay: '-3.2s',
    depth: 'mid',
    hideMobile: true,
  },
  {
    left: '53%',
    top: '71%',
    size: 3.5,
    path: 'c',
    driftDuration: '10.5s',
    driftDelay: '-5.8s',
    glowDuration: '5.1s',
    glowDelay: '-4.1s',
    depth: 'close',
  },
  {
    left: '9%',
    top: '77%',
    size: 2.5,
    path: 'a',
    driftDuration: '15.1s',
    driftDelay: '-12.4s',
    glowDuration: '6.9s',
    glowDelay: '-2.5s',
    depth: 'distant',
  },
  {
    left: '71%',
    top: '83%',
    size: 3,
    path: 'b',
    driftDuration: '12.8s',
    driftDelay: '-7.3s',
    glowDuration: '4.4s',
    glowDelay: '-1.5s',
    depth: 'mid',
    hideMobile: true,
  },
]

export function ThemeHeaderAmbient({ themeId }: { themeId: AppThemeId }) {
  if (themeId === 'ember') {
    // Full below-header hanging pendant lamp lives in ThemeLibraryBackdrop so
    // it is never clipped or hidden behind the sticky header controls.
    return null
  }

  if (themeId === 'meadow') {
    // Full below-header golden sun lives in ThemeLibraryBackdrop so it is
    // never clipped by the sticky header height.
    return null
  }

  if (themeId === 'sakura') {
    // Full top-right cherry branch & drifting petals live in ThemeLibraryBackdrop
    // so they are never clipped by the sticky header height.
    return null
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {FIREFLIES.map((dot, idx) => (
        <FireflyDot key={idx} dot={dot} />
      ))}
    </div>
  )
}

function buildPinePath(
  cx: number,
  baseY: number,
  height: number,
  width: number,
): string {
  const hw = width / 2
  const tipY = baseY - height
  const fmt = (n: number) => n.toFixed(1)
  const x = (factor: number) => fmt(cx + factor * hw)
  const y = (factor: number) => fmt(tipY + factor * height)

  return [
    `M${fmt(cx)},${fmt(tipY)}`,
    `C${x(0.09)},${y(0.12)} ${x(0.2)},${y(0.22)} ${x(0.38)},${y(0.29)}`,
    `Q${x(0.23)},${y(0.3)} ${x(0.14)},${y(0.27)}`,
    `C${x(0.29)},${y(0.37)} ${x(0.46)},${y(0.46)} ${x(0.64)},${y(0.52)}`,
    `Q${x(0.38)},${y(0.53)} ${x(0.22)},${y(0.49)}`,
    `C${x(0.41)},${y(0.6)} ${x(0.65)},${y(0.68)} ${x(0.86)},${y(0.73)}`,
    `Q${x(0.52)},${y(0.75)} ${x(0.3)},${y(0.7)}`,
    `C${x(0.52)},${y(0.8)} ${x(0.78)},${y(0.86)} ${x(1)},${y(0.9)}`,
    `Q${x(0.58)},${y(0.92)} ${x(0.1)},${y(0.89)}`,
    `L${x(0.1)},${fmt(baseY)} L${x(-0.1)},${fmt(baseY)} L${x(-0.1)},${y(0.89)}`,
    `Q${x(-0.58)},${y(0.92)} ${x(-1)},${y(0.9)}`,
    `C${x(-0.78)},${y(0.86)} ${x(-0.52)},${y(0.8)} ${x(-0.3)},${y(0.7)}`,
    `Q${x(-0.52)},${y(0.75)} ${x(-0.86)},${y(0.73)}`,
    `C${x(-0.65)},${y(0.68)} ${x(-0.41)},${y(0.6)} ${x(-0.22)},${y(0.49)}`,
    `Q${x(-0.38)},${y(0.53)} ${x(-0.64)},${y(0.52)}`,
    `C${x(-0.46)},${y(0.46)} ${x(-0.29)},${y(0.37)} ${x(-0.14)},${y(0.27)}`,
    `Q${x(-0.23)},${y(0.3)} ${x(-0.38)},${y(0.29)}`,
    `C${x(-0.2)},${y(0.22)} ${x(-0.09)},${y(0.12)} ${fmt(cx)},${fmt(tipY)} Z`,
  ].join(' ')
}

function buildPineUpperPath(
  cx: number,
  baseY: number,
  height: number,
  width: number,
): string {
  const hw = width / 2
  const tipY = baseY - height
  const fmt = (n: number) => n.toFixed(1)
  const x = (factor: number) => fmt(cx + factor * hw)
  const y = (factor: number) => fmt(tipY + factor * height)

  return [
    `M${fmt(cx)},${fmt(tipY)}`,
    `C${x(0.09)},${y(0.12)} ${x(0.2)},${y(0.22)} ${x(0.38)},${y(0.29)}`,
    `Q${x(0.23)},${y(0.3)} ${x(0.14)},${y(0.27)}`,
    `C${x(0.29)},${y(0.37)} ${x(0.46)},${y(0.46)} ${x(0.64)},${y(0.52)}`,
    `Q${x(0.38)},${y(0.53)} ${x(0.22)},${y(0.49)}`,
    `L${x(0.22)},${y(0.55)} L${x(-0.22)},${y(0.55)} L${x(-0.22)},${y(0.49)}`,
    `Q${x(-0.38)},${y(0.53)} ${x(-0.64)},${y(0.52)}`,
    `C${x(-0.46)},${y(0.46)} ${x(-0.29)},${y(0.37)} ${x(-0.14)},${y(0.27)}`,
    `Q${x(-0.23)},${y(0.3)} ${x(-0.38)},${y(0.29)}`,
    `C${x(-0.2)},${y(0.22)} ${x(-0.09)},${y(0.12)} ${fmt(cx)},${fmt(tipY)} Z`,
  ].join(' ')
}

function buildPineLowerPath(
  cx: number,
  baseY: number,
  height: number,
  width: number,
): string {
  const hw = width / 2
  const tipY = baseY - height
  const fmt = (n: number) => n.toFixed(1)
  const x = (factor: number) => fmt(cx + factor * hw)
  const y = (factor: number) => fmt(tipY + factor * height)

  return [
    `M${x(-0.22)},${y(0.49)} L${x(0.22)},${y(0.49)}`,
    `C${x(0.41)},${y(0.6)} ${x(0.65)},${y(0.68)} ${x(0.86)},${y(0.73)}`,
    `Q${x(0.52)},${y(0.75)} ${x(0.3)},${y(0.7)}`,
    `C${x(0.52)},${y(0.8)} ${x(0.78)},${y(0.86)} ${x(1)},${y(0.9)}`,
    `Q${x(0.58)},${y(0.92)} ${x(0.1)},${y(0.89)}`,
    `L${x(0.1)},${fmt(baseY)} L${x(-0.1)},${fmt(baseY)} L${x(-0.1)},${y(0.89)}`,
    `Q${x(-0.58)},${y(0.92)} ${x(-1)},${y(0.9)}`,
    `C${x(-0.78)},${y(0.86)} ${x(-0.52)},${y(0.8)} ${x(-0.3)},${y(0.7)}`,
    `Q${x(-0.52)},${y(0.75)} ${x(-0.86)},${y(0.73)}`,
    `C${x(-0.65)},${y(0.68)} ${x(-0.41)},${y(0.6)} ${x(-0.22)},${y(0.49)} Z`,
  ].join(' ')
}

const FOREST_DISTANT_PINES: ReadonlyArray<{
  cx: number
  baseY: number
  height: number
  width: number
  opacity: number
  duration: string
  delay: string
}> = [
  { cx: 250, baseY: 164, height: 72, width: 22, opacity: 0.72, duration: '14.2s', delay: '-3.1s' },
  { cx: 286, baseY: 164, height: 58, width: 18, opacity: 0.66, duration: '15.8s', delay: '-9.4s' },
  { cx: 495, baseY: 170, height: 62, width: 19, opacity: 0.7, duration: '13.4s', delay: '-5.7s' },
  { cx: 696, baseY: 172, height: 54, width: 17, opacity: 0.66, duration: '15.1s', delay: '-11.2s' },
  { cx: 726, baseY: 172, height: 66, width: 20, opacity: 0.76, duration: '13.9s', delay: '-2.6s' },
  { cx: 1016, baseY: 168, height: 58, width: 18, opacity: 0.72, duration: '16s', delay: '-7.8s' },
  { cx: 1288, baseY: 164, height: 74, width: 22, opacity: 0.76, duration: '14.6s', delay: '-4.3s' },
  { cx: 1326, baseY: 164, height: 58, width: 18, opacity: 0.68, duration: '13.1s', delay: '-10.5s' },
]

const FOREST_FOREGROUND_PINES: ReadonlyArray<{
  cx: number
  baseY: number
  height: number
  width: number
  opacity: number
  sway: 'a' | 'b'
  trunkDuration: string
  trunkDelay: string
  foliageDuration: string
  foliageDelay: string
}> = [
  { cx: 184, baseY: 200, height: 118, width: 38, opacity: 0.94, sway: 'a', trunkDuration: '8.7s', trunkDelay: '-2.3s', foliageDuration: '4.9s', foliageDelay: '-1.6s' },
  { cx: 226, baseY: 200, height: 88, width: 29, opacity: 0.88, sway: 'b', trunkDuration: '10.4s', trunkDelay: '-6.1s', foliageDuration: '5.8s', foliageDelay: '-3.4s' },
  { cx: 596, baseY: 200, height: 76, width: 25, opacity: 0.86, sway: 'a', trunkDuration: '11.8s', trunkDelay: '-8.9s', foliageDuration: '6.4s', foliageDelay: '-2.2s' },
  { cx: 1086, baseY: 200, height: 82, width: 27, opacity: 0.88, sway: 'b', trunkDuration: '9.3s', trunkDelay: '-4.7s', foliageDuration: '4.5s', foliageDelay: '-3.8s' },
  { cx: 1408, baseY: 200, height: 98, width: 32, opacity: 0.88, sway: 'a', trunkDuration: '7.5s', trunkDelay: '-3.2s', foliageDuration: '5.3s', foliageDelay: '-0.9s' },
  { cx: 1454, baseY: 200, height: 124, width: 40, opacity: 0.95, sway: 'b', trunkDuration: '11.1s', trunkDelay: '-7.4s', foliageDuration: '4.2s', foliageDelay: '-2.7s' },
  { cx: 1498, baseY: 200, height: 88, width: 29, opacity: 0.86, sway: 'a', trunkDuration: '9.8s', trunkDelay: '-5.5s', foliageDuration: '6.1s', foliageDelay: '-4.1s' },
]

const SAKURA_PETAL_CLASSIC =
  'M12 26C6.5 22.5 2.5 16.5 3.5 10C4.2 5.4 7.5 2.2 10.6 2.8C11.4 3 11.8 4.4 12 5.8C12.2 4.4 12.6 3 13.4 2.8C16.5 2.2 19.8 5.4 20.5 10C21.5 16.5 17.5 22.5 12 26Z'

const SAKURA_PETAL_SLENDER =
  'M10 28C5.2 23.6 2.4 17.2 3.2 9.8C3.7 5.2 6.2 2.4 8.7 2.6C9.4 2.7 9.8 4.2 10 5.4C10.2 4.2 10.6 2.7 11.3 2.6C13.8 2.4 16.3 5.2 16.8 9.8C17.6 17.2 14.8 23.6 10 28Z'

type PetalFallVariant = 'left' | 'gentle'
type PetalSwayVariant = 'a' | 'b' | 'c'
type PetalShape = 'classic' | 'slender'

interface SakuraPetalSpec {
  left: string
  size: number
  color: string
  opacity: number
  shape: PetalShape
  startRot: number
  fall: PetalFallVariant
  driftX: string
  fallDuration: string
  fallDelay: string
  sway: PetalSwayVariant
  swayPx: string
  swayDuration: string
  swayDelay: string
  hideMobile?: boolean
}

const DRIFTING_PETALS: ReadonlyArray<SakuraPetalSpec> = [
  {
    left: '6%',
    size: 10,
    color: '#F6C8D6',
    opacity: 0.45,
    shape: 'slender',
    startRot: 18,
    fall: 'gentle',
    driftX: '4vw',
    fallDuration: '21.4s',
    fallDelay: '-16.8s',
    sway: 'a',
    swayPx: '22px',
    swayDuration: '4.7s',
    swayDelay: '-2.1s',
    hideMobile: true,
  },
  {
    left: '14%',
    size: 12,
    color: '#F2B0C3',
    opacity: 0.66,
    shape: 'classic',
    startRot: -34,
    fall: 'gentle',
    driftX: '2vw',
    fallDuration: '16.9s',
    fallDelay: '-3.4s',
    sway: 'c',
    swayPx: '19px',
    swayDuration: '3.7s',
    swayDelay: '-1.6s',
  },
  {
    left: '23%',
    size: 9,
    color: '#F3BACB',
    opacity: 0.42,
    shape: 'classic',
    startRot: 52,
    fall: 'left',
    driftX: '-12vw',
    fallDuration: '23.1s',
    fallDelay: '-10.9s',
    sway: 'b',
    swayPx: '28px',
    swayDuration: '5.3s',
    swayDelay: '-3.2s',
    hideMobile: true,
  },
  {
    left: '31%',
    size: 15,
    color: '#EA95AE',
    opacity: 0.79,
    shape: 'slender',
    startRot: -14,
    fall: 'left',
    driftX: '-16vw',
    fallDuration: '13.6s',
    fallDelay: '-9.5s',
    sway: 'a',
    swayPx: '36px',
    swayDuration: '3.3s',
    swayDelay: '-0.8s',
  },
  {
    left: '42%',
    size: 11,
    color: '#F6C8D6',
    opacity: 0.52,
    shape: 'slender',
    startRot: 68,
    fall: 'gentle',
    driftX: '-5vw',
    fallDuration: '19.8s',
    fallDelay: '-18.2s',
    sway: 'c',
    swayPx: '24px',
    swayDuration: '4.3s',
    swayDelay: '-2.9s',
    hideMobile: true,
  },
  {
    left: '51%',
    size: 13,
    color: '#EC9DB4',
    opacity: 0.71,
    shape: 'classic',
    startRot: -46,
    fall: 'left',
    driftX: '-21vw',
    fallDuration: '15.2s',
    fallDelay: '-1.4s',
    sway: 'b',
    swayPx: '38px',
    swayDuration: '4.1s',
    swayDelay: '-1.9s',
    hideMobile: true,
  },
  {
    left: '57%',
    size: 14,
    color: '#F2B0C3',
    opacity: 0.68,
    shape: 'slender',
    startRot: 26,
    fall: 'left',
    driftX: '-14vw',
    fallDuration: '14.7s',
    fallDelay: '-12.1s',
    sway: 'a',
    swayPx: '32px',
    swayDuration: '3.9s',
    swayDelay: '-2.5s',
  },
  {
    left: '62%',
    size: 17,
    color: '#E283A0',
    opacity: 0.85,
    shape: 'classic',
    startRot: -22,
    fall: 'left',
    driftX: '-24vw',
    fallDuration: '11.2s',
    fallDelay: '-6.7s',
    sway: 'b',
    swayPx: '44px',
    swayDuration: '3.1s',
    swayDelay: '-1.1s',
  },
  {
    left: '67%',
    size: 10,
    color: '#F3BACB',
    opacity: 0.48,
    shape: 'classic',
    startRot: 44,
    fall: 'gentle',
    driftX: '-3vw',
    fallDuration: '20.6s',
    fallDelay: '-7.8s',
    sway: 'c',
    swayPx: '18px',
    swayDuration: '5.1s',
    swayDelay: '-3.6s',
    hideMobile: true,
  },
  {
    left: '71%',
    size: 12,
    color: '#EC9DB4',
    opacity: 0.64,
    shape: 'slender',
    startRot: -58,
    fall: 'left',
    driftX: '-18vw',
    fallDuration: '16.1s',
    fallDelay: '-4.5s',
    sway: 'a',
    swayPx: '29px',
    swayDuration: '3.5s',
    swayDelay: '-2.3s',
  },
  {
    left: '76%',
    size: 18,
    color: '#EA95AE',
    opacity: 0.88,
    shape: 'classic',
    startRot: 12,
    fall: 'left',
    driftX: '-19vw',
    fallDuration: '10.7s',
    fallDelay: '-1.8s',
    sway: 'c',
    swayPx: '40px',
    swayDuration: '2.9s',
    swayDelay: '-0.5s',
  },
  {
    left: '79%',
    size: 9,
    color: '#F6C8D6',
    opacity: 0.44,
    shape: 'slender',
    startRot: -38,
    fall: 'gentle',
    driftX: '5vw',
    fallDuration: '22.3s',
    fallDelay: '-13.6s',
    sway: 'b',
    swayPx: '21px',
    swayDuration: '5.6s',
    swayDelay: '-4.1s',
    hideMobile: true,
  },
  {
    left: '83%',
    size: 13,
    color: '#F2B0C3',
    opacity: 0.74,
    shape: 'classic',
    startRot: 58,
    fall: 'left',
    driftX: '-15vw',
    fallDuration: '13.9s',
    fallDelay: '-11.4s',
    sway: 'a',
    swayPx: '34px',
    swayDuration: '4.4s',
    swayDelay: '-1.4s',
  },
  {
    left: '87%',
    size: 16,
    color: '#E283A0',
    opacity: 0.82,
    shape: 'slender',
    startRot: -18,
    fall: 'gentle',
    driftX: '-6vw',
    fallDuration: '12.9s',
    fallDelay: '-10.8s',
    sway: 'b',
    swayPx: '46px',
    swayDuration: '3.2s',
    swayDelay: '-2.6s',
  },
  {
    left: '90%',
    size: 12,
    color: '#EC9DB4',
    opacity: 0.62,
    shape: 'slender',
    startRot: 36,
    fall: 'left',
    driftX: '-22vw',
    fallDuration: '17.3s',
    fallDelay: '-8.7s',
    sway: 'c',
    swayPx: '27px',
    swayDuration: '4.9s',
    swayDelay: '-3.3s',
    hideMobile: true,
  },
  {
    left: '93%',
    size: 11,
    color: '#F3BACB',
    opacity: 0.55,
    shape: 'classic',
    startRot: -64,
    fall: 'left',
    driftX: '-11vw',
    fallDuration: '18.3s',
    fallDelay: '-2.4s',
    sway: 'a',
    swayPx: '16px',
    swayDuration: '5.2s',
    swayDelay: '-1.7s',
  },
  {
    left: '96%',
    size: 15,
    color: '#EA95AE',
    opacity: 0.78,
    shape: 'classic',
    startRot: 22,
    fall: 'gentle',
    driftX: '-4vw',
    fallDuration: '11.9s',
    fallDelay: '-5.2s',
    sway: 'c',
    swayPx: '31px',
    swayDuration: '3.4s',
    swayDelay: '-2s',
    hideMobile: true,
  },
  {
    left: '98%',
    size: 14,
    color: '#F2B0C3',
    opacity: 0.76,
    shape: 'slender',
    startRot: -28,
    fall: 'left',
    driftX: '-17vw',
    fallDuration: '15.8s',
    fallDelay: '-14.2s',
    sway: 'b',
    swayPx: '35px',
    swayDuration: '3.8s',
    swayDelay: '-0.9s',
  },
]

export function ThemeLibraryBackdrop({
  themeId,
  hasFiltersRow = false,
}: {
  themeId: AppThemeId
  hasFiltersRow?: boolean
}) {
  if (themeId === 'ember') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
        {/* Full-viewport ambient warm wall light (never clipped by a narrow box) */}
        <div
          className="sanctum-lamp-glow pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 72% at 84% 26%, rgba(224, 164, 88, 0.2) 0%, rgba(224, 164, 88, 0.1) 28%, rgba(196, 134, 62, 0.04) 55%, rgba(23, 19, 15, 0) 84%), radial-gradient(ellipse 52% 46% at 84% 72%, rgba(224, 164, 88, 0.09) 0%, rgba(224, 164, 88, 0.03) 48%, rgba(23, 19, 15, 0) 80%)',
          }}
        />

        {/* Flat-vector hanging pendant lamp: compact & clear of Filters/Finished on phones */}
        <svg
          viewBox="0 0 260 390"
          preserveAspectRatio="xMidYMin meet"
          fill="none"
          className={`absolute right-2 h-auto w-[78px] overflow-visible sm:right-[7%] sm:top-[72px] sm:w-[clamp(140px,18vw,250px)] lg:right-[10%] ${
            hasFiltersRow ? 'top-[178px]' : 'top-[64px]'
          }`}
        >
          <defs>
            <linearGradient
              id="ember-lamp-cone"
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor="#F2B863" stopOpacity="0.24" />
              <stop offset="32%" stopColor="#E0A458" stopOpacity="0.12" />
              <stop offset="68%" stopColor="#E0A458" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#E0A458" stopOpacity="0" />
            </linearGradient>
            <radialGradient
              id="ember-bulb-halo"
              cx="50%"
              cy="50%"
              r="50%"
              gradientUnits="objectBoundingBox"
            >
              <stop offset="0%" stopColor="#F2B863" stopOpacity="0.34" />
              <stop offset="55%" stopColor="#E0A458" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#E0A458" stopOpacity="0" />
            </radialGradient>
            <filter
              id="ember-cone-blur"
              x="-120%"
              y="-40%"
              width="340%"
              height="240%"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur stdDeviation="24" />
            </filter>
            <filter
              id="ember-halo-blur"
              x="-120%"
              y="-120%"
              width="340%"
              height="340%"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur stdDeviation="16" />
            </filter>
          </defs>

          {/* Slim vertical cord extending behind the sticky header border */}
          <line
            x1="130"
            y1="-24"
            x2="130"
            y2="140"
            stroke="#9E9384"
            strokeWidth="3"
          />

          {/* Soft feathered breathing downward light pool and bulb halo */}
          <g className="sanctum-lamp-glow">
            <polygon
              points="82,200 178,200 320,720 -60,720"
              fill="url(#ember-lamp-cone)"
              filter="url(#ember-cone-blur)"
            />
            <ellipse
              cx="130"
              cy="212"
              rx="76"
              ry="52"
              fill="url(#ember-bulb-halo)"
              filter="url(#ember-halo-blur)"
            />
          </g>

          {/* Flat minimalist socket cap */}
          <rect x="122" y="131" width="16" height="10" rx="2" fill="#B98A49" />
          <rect x="118" y="140" width="24" height="4" rx="1.5" fill="#9B7038" />

          {/* Flat semi-circular amber dome with simple clean inner rim */}
          <path
            d="M72 196C72 162 96 140 130 140C164 140 188 162 188 196H72Z"
            fill="#E0A458"
          />
          <ellipse cx="130" cy="196" rx="58" ry="8" fill="#B87D38" />

          {/* Permanent opaque flat cream oval bulb + soft breathing overlay */}
          <ellipse cx="130" cy="204" rx="21" ry="9.5" fill="#FBE4B0" />
          <ellipse
            cx="130"
            cy="204"
            rx="21"
            ry="9.5"
            fill="#FFF3D1"
            className="sanctum-lamp-bulb"
          />
        </svg>

        {/* Bottom-left shadowed flat-vector books outside the lamp pool */}
        <svg
          viewBox="0 0 210 150"
          preserveAspectRatio="xMinYMax meet"
          fill="none"
          className="absolute bottom-[24px] left-[3%] h-auto w-[78px] opacity-60 sm:bottom-[27px] sm:left-[6%] sm:w-[clamp(115px,15vw,185px)]"
        >
          {/* Book L1: upright deep shadow brown */}
          <rect x="16" y="46" width="26" height="104" rx="1" fill="#2B221A" />
          <rect
            x="16"
            y="60"
            width="26"
            height="1.8"
            fill="#7A6852"
            opacity="0.22"
          />
          <rect
            x="16"
            y="134"
            width="26"
            height="1.8"
            fill="#7A6852"
            opacity="0.2"
          />

          {/* Book L2: shorter upright shadowed olive */}
          <rect x="45" y="64" width="23" height="86" rx="1" fill="#2F3325" />
          <rect
            x="45"
            y="76"
            width="23"
            height="1.5"
            fill="#7A6852"
            opacity="0.2"
          />

          {/* Book L3: tall upright shadowed mahogany */}
          <rect x="71" y="38" width="29" height="112" rx="1" fill="#3A241E" />
          <rect
            x="71"
            y="52"
            width="29"
            height="1.8"
            fill="#7A6852"
            opacity="0.24"
          />
          <rect
            x="71"
            y="57"
            width="29"
            height="1.5"
            fill="#7A6852"
            opacity="0.18"
          />
          <rect
            x="71"
            y="133"
            width="29"
            height="1.8"
            fill="#7A6852"
            opacity="0.22"
          />

          {/* Book L4: upright dark espresso */}
          <rect x="103" y="54" width="25" height="96" rx="1" fill="#281F18" />
          <rect
            x="103"
            y="134"
            width="25"
            height="1.8"
            fill="#7A6852"
            opacity="0.18"
          />

          {/* Book L5: gently leaning left (-10°) against Book L4 */}
          <g transform="rotate(-10 144 150)">
            <rect x="144" y="58" width="22" height="92" rx="1" fill="#2B221A" />
            <rect
              x="144"
              y="72"
              width="22"
              height="1.6"
              fill="#7A6852"
              opacity="0.2"
            />
            <rect
              x="144"
              y="135"
              width="22"
              height="1.6"
              fill="#7A6852"
              opacity="0.18"
            />
          </g>
        </svg>

        {/* Bottom-right minimalist books + steaming cup */}
        <svg
          viewBox="0 0 560 150"
          preserveAspectRatio="xMaxYMax meet"
          fill="none"
          className="absolute bottom-[24px] right-[3%] h-auto w-[190px] sm:bottom-[27px] sm:right-[5%] sm:w-[clamp(260px,36vw,430px)]"
        >
          {/* Book 1: gently leaning right (+10°) against Book 2 */}
          <g transform="rotate(10 48 150)">
            <rect x="26" y="58" width="22" height="92" rx="1" fill="#C98C47" />
            <rect
              x="26"
              y="70"
              width="22"
              height="1.8"
              fill="#E6B972"
              opacity="0.62"
            />
            <rect
              x="26"
              y="135"
              width="22"
              height="1.8"
              fill="#E6B972"
              opacity="0.58"
            />
          </g>

          {/* Book 2: tall upright deep mahogany */}
          <rect x="64" y="42" width="28" height="108" rx="1" fill="#7A3A2E" />
          <rect
            x="64"
            y="56"
            width="28"
            height="2"
            fill="#E6B972"
            opacity="0.62"
          />
          <rect
            x="64"
            y="133"
            width="28"
            height="2"
            fill="#E6B972"
            opacity="0.6"
          />

          {/* Book 3: shorter upright warm olive */}
          <rect x="95" y="62" width="25" height="88" rx="1" fill="#667046" />
          <rect
            x="95"
            y="74"
            width="25"
            height="1.8"
            fill="#E6B972"
            opacity="0.58"
          />

          {/* Book 4: wide upright espresso umber */}
          <rect x="123" y="34" width="31" height="116" rx="1" fill="#5A493A" />
          <rect
            x="123"
            y="49"
            width="31"
            height="2"
            fill="#E6B972"
            opacity="0.65"
          />
          <rect
            x="123"
            y="54"
            width="31"
            height="1.5"
            fill="#E6B972"
            opacity="0.55"
          />
          <rect
            x="123"
            y="133"
            width="31"
            height="2"
            fill="#E6B972"
            opacity="0.62"
          />

          {/* Book 5: upright terracotta */}
          <rect x="157" y="48" width="28" height="102" rx="1" fill="#8E4732" />
          <rect
            x="157"
            y="62"
            width="28"
            height="2"
            fill="#E6B972"
            opacity="0.66"
          />
          <rect
            x="157"
            y="134"
            width="28"
            height="1.8"
            fill="#E6B972"
            opacity="0.6"
          />

          {/* Book 6: gently leaning left (-11°) against Book 5 */}
          <g transform="rotate(-11 202 150)">
            <rect x="202" y="60" width="22" height="90" rx="1" fill="#B87C3B" />
            <rect
              x="202"
              y="72"
              width="22"
              height="1.8"
              fill="#E6B972"
              opacity="0.62"
            />
            <rect
              x="202"
              y="135"
              width="22"
              height="1.8"
              fill="#E6B972"
              opacity="0.58"
            />
          </g>

          {/* Small horizontal stack of 2 flat-vector books */}
          <g>
            {/* Bottom horizontal book */}
            <rect
              x="278"
              y="126"
              width="112"
              height="24"
              rx="2"
              fill="#8E4732"
            />
            <rect x="286" y="130" width="100" height="16" fill="#DDD0B8" />
            <polygon
              points="368,130 374,130 374,150 371,147 368,150"
              fill="#E0A458"
            />
            {/* Top horizontal book */}
            <rect
              x="288"
              y="104"
              width="94"
              height="22"
              rx="2"
              fill="#524031"
            />
            <rect x="295" y="108" width="83" height="14" fill="#DDD0B8" />
          </g>

          {/* Single minimalist flat-vector mug on a flat saucer + 2 gentle steam wisps */}
          <g>
            <path
              d="M469 98C465 89 473 82 469 72C466 65 470 59 469 54"
              stroke="#E2D3BC"
              strokeWidth="1.5"
              strokeLinecap="round"
              fill="none"
              className="sanctum-steam-wisp"
            />
            <path
              d="M484 96C488 88 480 80 484 71C487 64 483 59 484 55"
              stroke="#E2D3BC"
              strokeWidth="1.5"
              strokeLinecap="round"
              fill="none"
              className="sanctum-steam-wisp"
              style={{ animationDelay: '-3.5s' }}
            />
            <path
              d="M500 113H508C515 113 519 117 519 124C519 131 515 135 508 135H500"
              stroke="#C8B69F"
              strokeWidth="5"
              strokeLinecap="round"
              fill="none"
            />
            <rect x="451" y="106" width="50" height="38" rx="4" fill="#C8B69F" />
            <rect x="451" y="106" width="50" height="4" rx="2" fill="#9E8C76" />
            <rect x="434" y="144" width="84" height="6" rx="3" fill="#9E8C76" />
          </g>
        </svg>

        {/* Minimalist flat shelf with left-to-right shadow-to-light gradients and soft underside shadow */}
        <div className="absolute inset-x-4 bottom-[12px] h-[12px] sm:inset-x-6 sm:bottom-[15px]">
          <div
            className="absolute inset-0 overflow-hidden rounded-sm"
            style={{
              background:
                'linear-gradient(90deg, #1E1712 0%, #211914 26%, #2C2119 46%, #3D2E22 64%, #523D2C 82%, #4B3829 92%, #413123 100%)',
            }}
          >
            <div
              className="absolute inset-x-0 top-0 h-[3px]"
              style={{
                background:
                  'linear-gradient(90deg, #2A2018 0%, #2E231A 24%, #3D2E22 44%, #5A4331 62%, #7D5E43 80%, #72563E 91%, #5D4735 100%)',
              }}
            />
            <div
              className="sanctum-lamp-glow absolute inset-x-0 top-0 h-[3px]"
              style={{
                background:
                  'linear-gradient(90deg, rgba(242, 184, 99, 0) 48%, rgba(242, 184, 99, 0.24) 68%, rgba(242, 184, 99, 0.46) 84%, rgba(242, 184, 99, 0.14) 100%)',
              }}
            />
          </div>
          <div
            className="absolute inset-x-0 top-full h-[12px] sm:h-[15px]"
            style={{
              background:
                'linear-gradient(180deg, rgba(10, 7, 5, 0.58) 0%, rgba(10, 7, 5, 0) 100%)',
            }}
          />
        </div>
      </div>
    )
  }

  if (themeId === 'meadow') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
        {/* Soft morning sky gradient + wide sunlit glow around the upper-right sun */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 54% at 88% 26%, rgba(255, 240, 185, 0.28) 0%, rgba(255, 240, 185, 0) 70%), linear-gradient(180deg, #D9ECF4 0%, #E9F3F0 38%, #F4F7EB 70%, #FAF8EC 100%)',
          }}
        />

        {/* Slowly drifting flat white pill clouds across the upper sky */}
        <svg
          viewBox="0 0 140 60"
          fill="none"
          className="sanctum-cloud sanctum-cloud-1 top-[22%] h-auto w-[clamp(90px,10.5vw,142px)] opacity-95"
          style={{ animationDuration: '90s', animationDelay: '-18s' }}
        >
          <rect x="4" y="26" width="132" height="30" rx="15" fill="#FFFFFF" />
          <circle cx="58" cy="28" r="24" fill="#FFFFFF" />
        </svg>
        <svg
          viewBox="0 0 140 60"
          fill="none"
          className="sanctum-cloud sanctum-cloud-2 top-[14%] h-auto w-[clamp(70px,8vw,108px)] opacity-85"
          style={{ animationDuration: '118s', animationDelay: '-48s' }}
        >
          <rect x="4" y="26" width="132" height="30" rx="15" fill="#FFFFFF" />
          <circle cx="58" cy="28" r="24" fill="#FFFFFF" />
        </svg>
        <svg
          viewBox="0 0 140 60"
          fill="none"
          className="sanctum-cloud sanctum-cloud-3 top-[26%] hidden h-auto w-[clamp(60px,6.5vw,88px)] opacity-75 sm:block"
          style={{ animationDuration: '140s', animationDelay: '-86s' }}
        >
          <rect x="4" y="26" width="132" height="30" rx="15" fill="#FFFFFF" />
          <circle cx="58" cy="28" r="24" fill="#FFFFFF" />
        </svg>

        {/* Stationary shining concentric sun clear of header / empty card / filter bar */}
        <svg
          viewBox="0 0 220 220"
          fill="none"
          className={`absolute h-auto overflow-visible ${
            hasFiltersRow
              ? 'right-[4%] top-[190px] w-[86px] sm:right-[5.5%] sm:top-[140px] sm:w-[clamp(112px,13vw,172px)]'
              : 'right-[5%] top-[78px] w-[88px] sm:right-[5.5%] sm:top-[92px] sm:w-[clamp(112px,13vw,172px)]'
          }`}
        >
          <defs>
            <radialGradient
              id="meadow-sun-bloom"
              cx="50%"
              cy="50%"
              r="50%"
              gradientUnits="objectBoundingBox"
            >
              <stop offset="0%" stopColor="#F6D97A" stopOpacity="0.48" />
              <stop offset="58%" stopColor="#F6D97A" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#F6D97A" stopOpacity="0" />
            </radialGradient>
            <radialGradient
              id="meadow-sun-core"
              cx="45%"
              cy="40%"
              r="60%"
              gradientUnits="objectBoundingBox"
            >
              <stop offset="0%" stopColor="#F8DA78" />
              <stop offset="70%" stopColor="#F0C656" />
              <stop offset="100%" stopColor="#EEBE47" />
            </radialGradient>
          </defs>
          <g className="sanctum-sun-shine-outer">
            <circle cx="110" cy="110" r="108" fill="url(#meadow-sun-bloom)" />
            <circle cx="110" cy="110" r="82" fill="#F2E2B1" />
          </g>
          <circle
            cx="110"
            cy="110"
            r="58"
            fill="#F2D787"
            className="sanctum-sun-shine-mid"
          />
          <circle cx="110" cy="110" r="36" fill="url(#meadow-sun-core)" />
        </svg>

        {/* Left-side far misty peaks + smaller near snow-capped peak */}
        <svg
          viewBox="0 0 640 420"
          preserveAspectRatio="xMinYMax meet"
          fill="none"
          className="absolute bottom-[28px] left-[-2vw] h-auto max-h-[60vh] w-[clamp(240px,44vw,620px)] sm:bottom-[36px] sm:left-[-1vw]"
        >
          <polygon
            points="180,420 385,150 610,420"
            fill="#E3EBE0"
            className="hidden sm:block"
          />
          <polygon points="-20,420 190,95 430,420" fill="#D6E2D1" />
          <polygon
            points="-10,420 79.64,294.5 99,286.5 115,303.5 132,286.5 151.77,294.5 245,420"
            fill="#7B9377"
          />
          <polygon
            points="115,245 78.57,296 99,288 115,305 132,288 152.89,296"
            fill="#FFFFFF"
          />
        </svg>

        {/* Right-side far misty peaks + twin near snow-capped mountains (locked aspect ratio) */}
        <svg
          viewBox="0 0 760 500"
          preserveAspectRatio="xMaxYMax meet"
          fill="none"
          className="absolute bottom-[28px] right-[2vw] h-auto max-h-[68vh] w-[clamp(300px,50vw,700px)] sm:bottom-[36px] sm:right-[4vw]"
        >
          <polygon
            points="0,500 128,285 280,500"
            fill="#E3EBE0"
            className="hidden sm:block"
          />
          <polygon points="462,500 610,185 758,500" fill="#D6E2D1" />
          <polygon
            points="35,500 228.29,217.5 266,202.5 295,230.5 325,203.5 361.71,217.5 555,500"
            fill="#849B7F"
          />
          <polygon
            points="295,120 227.26,219 266,204 295,232 325,205 362.74,219"
            fill="#FFFFFF"
          />
          <polygon
            points="265,500 450.68,279.5 482,268.5 505,294.5 528,268.5 559.32,279.5 745,500"
            fill="#6F886B"
          />
          <polygon
            points="505,215 449.42,281 482,270 505,296 528,270 560.58,281"
            fill="#FFFFFF"
          />
        </svg>

        {/* Lower, gentler double meadow hills tucked across the mountain bases */}
        <svg
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
          fill="none"
          className="absolute inset-x-0 bottom-0 h-[clamp(74px,13vh,135px)] w-full"
        >
          <path
            d="M0,78 C290,34 590,54 880,86 C1110,108 1285,78 1440,34 L1440,160 L0,160 Z"
            fill="#CAD9B3"
          />
          <path
            d="M0,116 C320,80 680,92 1000,124 C1210,144 1345,134 1440,92 L1440,160 L0,160 Z"
            fill="#A7C286"
          />
        </svg>
      </div>
    )
  }

  if (themeId === 'sakura') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
        {/* Bold tapered cherry branch: scaled down below mobile filter/status bar */}
        <svg
          viewBox="0 0 520 340"
          preserveAspectRatio="xMaxYMin meet"
          fill="none"
          className={`absolute right-0 h-auto w-[185px] opacity-95 sm:w-[clamp(280px,42vw,620px)] ${
            hasFiltersRow
              ? 'top-[184px] sm:top-[142px]'
              : 'top-[74px] sm:top-[84px]'
          }`}
        >
          <g className="sanctum-branch-sway">
            {/* Back layer blush circles nestled softly behind branches */}
            <g
              className="sanctum-blossom-rustle"
              style={{ animationDuration: '4.3s', animationDelay: '-1.4s' }}
            >
              <circle cx="158" cy="78" r="18" fill="#F7CBD7" />
            </g>
            <g
              className="sanctum-blossom-rustle"
              style={{ animationDuration: '5.1s', animationDelay: '-3.2s' }}
            >
              <circle cx="296" cy="86" r="24" fill="#F7CBD7" />
            </g>
            <g
              className="sanctum-blossom-rustle"
              style={{ animationDuration: '4.6s', animationDelay: '-3.9s' }}
            >
              <circle cx="278" cy="178" r="23" fill="#F7CBD7" />
            </g>
            <g
              className="sanctum-blossom-rustle"
              style={{ animationDuration: '5.9s', animationDelay: '-2.1s' }}
            >
              <circle cx="416" cy="62" r="26" fill="#F7CBD7" />
              <circle cx="490" cy="56" r="22" fill="#F7CBD7" />
            </g>

            {/* Continuous tapered organic branch, lower-left fork, and downward-right twig */}
            <path
              d="M520 52C448 58 388 82 324 88C252 95 190 82 122 82C190 87 252 106 326 102C344 101 360 99 370 98.5C382 97 380 101 368 108C334 131 294 159 252 184C224 200 206 214 186 224C208 216 230 204 260 190C316 162 370 127 404 97C412 90 419 90 426 98C439 112 453 125 468 138C455 119 445 101 440 92C438 88 446 84 466 81.5C486 79 503 77 520 76Z"
              fill="#8A6D5E"
              fillRule="nonzero"
            />
            {/* Delicate upward spur seated deeply inside the main branch */}
            <path
              d="M300 97C284 78 271 62 256 46C267 64 276 78 286 98Z"
              fill="#8A6D5E"
            />

            {/* Foreground stem-attached blossom & bud clusters */}
            <g
              className="sanctum-blossom-rustle"
              style={{ animationDuration: '4.3s', animationDelay: '-1.4s' }}
            >
              <g stroke="#8A6D5E" strokeWidth="2.5" strokeLinecap="round">
                <line x1="214" y1="88" x2="214" y2="72" />
                <line x1="184" y1="86" x2="184" y2="98" />
              </g>
              <circle cx="214" cy="72" r="22" fill="#E0789A" />
              <circle cx="184" cy="98" r="14" fill="#E0789A" />
              <circle cx="258" cy="48" r="16" fill="#F7CBD7" />
              <circle cx="122" cy="82" r="7" fill="#F7CBD7" />
              <circle cx="240" cy="34" r="6.5" fill="#E0789A" />
            </g>

            <g
              className="sanctum-blossom-rustle"
              style={{ animationDuration: '5.1s', animationDelay: '-3.2s' }}
            >
              <line
                x1="330"
                y1="90"
                x2="330"
                y2="74"
                stroke="#8A6D5E"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle cx="330" cy="74" r="20" fill="#E0789A" />
            </g>

            <g
              className="sanctum-blossom-rustle"
              style={{ animationDuration: '4.6s', animationDelay: '-3.9s' }}
            >
              <g stroke="#8A6D5E" strokeWidth="2.5" strokeLinecap="round">
                <line x1="322" y1="138" x2="318" y2="158" />
                <line x1="246" y1="186" x2="244" y2="198" />
              </g>
              <circle cx="318" cy="158" r="19" fill="#E0789A" />
              <circle cx="244" cy="198" r="15" fill="#E0789A" />
              <circle cx="206" cy="216" r="13" fill="#F7CBD7" />
            </g>

            <g
              className="sanctum-blossom-rustle"
              style={{ animationDuration: '5.9s', animationDelay: '-2.1s' }}
            >
              <g stroke="#8A6D5E" strokeWidth="2.5" strokeLinecap="round">
                <line x1="452" y1="74" x2="452" y2="78" />
                <line x1="462" y1="126" x2="486" y2="118" />
              </g>
              <circle cx="452" cy="78" r="20" fill="#E0789A" />
              <circle cx="466" cy="134" r="17" fill="#F7CBD7" />
              <circle cx="486" cy="118" r="8" fill="#E0789A" />
            </g>
          </g>
        </svg>

        {/* 18 falling cherry-blossom petals with decoupled fall + 3D wind-sway */}
        {DRIFTING_PETALS.map((petal, idx) => {
          const isSlender = petal.shape === 'slender'
          return (
            <span
              key={idx}
              className={`sanctum-petal-fall sanctum-petal-fall-${petal.fall}${petal.hideMobile ? ' hidden sm:block' : ''}`}
              style={
                {
                  left: petal.left,
                  animationDuration: petal.fallDuration,
                  animationDelay: petal.fallDelay,
                  '--petal-opacity': String(petal.opacity),
                  '--petal-drift-x': petal.driftX,
                } as CSSProperties
              }
            >
              <svg
                viewBox={isSlender ? '0 0 20 30' : '0 0 24 28'}
                fill="none"
                className={`sanctum-petal-sway sanctum-petal-sway-${petal.sway}`}
                style={
                  {
                    width: `${petal.size}px`,
                    height: 'auto',
                    animationDuration: petal.swayDuration,
                    animationDelay: petal.swayDelay,
                    '--petal-sway': petal.swayPx,
                  } as CSSProperties
                }
              >
                <path
                  d={isSlender ? SAKURA_PETAL_SLENDER : SAKURA_PETAL_CLASSIC}
                  fill={petal.color}
                  transform={`rotate(${petal.startRot} ${isSlender ? '10 15' : '12 14'})`}
                />
              </svg>
            </span>
          )
        })}
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {BACKDROP_FIREFLIES.map((dot, idx) => (
        <FireflyDot key={idx} dot={dot} />
      ))}
      <svg
        viewBox="0 0 1680 200"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
        className="absolute inset-x-0 bottom-0 h-[132px] w-full sm:h-[192px]"
      >
        <defs>
          <linearGradient id="sanctum-forest-mist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0F1714" stopOpacity="0" />
            <stop offset="50%" stopColor="#1A2C24" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#1A2C24" stopOpacity="0.46" />
          </linearGradient>
          <linearGradient
            id="sanctum-forest-back-hill"
            x1="0"
            y1="0"
            x2="0"
            y2="1"
          >
            <stop offset="0%" stopColor="#243A30" stopOpacity="0.78" />
            <stop offset="68%" stopColor="#182720" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#0F1714" stopOpacity="0.98" />
          </linearGradient>
          <linearGradient
            id="sanctum-forest-front-hill"
            x1="0"
            y1="0"
            x2="0"
            y2="1"
          >
            <stop offset="0%" stopColor="#2D483A" stopOpacity="0.94" />
            <stop offset="65%" stopColor="#1B2D24" stopOpacity="0.97" />
            <stop offset="100%" stopColor="#0F1714" stopOpacity="1" />
          </linearGradient>
        </defs>

        <rect width="1680" height="200" fill="url(#sanctum-forest-mist)" />

        <path
          d="M0 130C210 106 410 116 610 134C810 152 1030 114 1260 110C1450 106 1575 120 1680 128V200H0V130Z"
          fill="url(#sanctum-forest-back-hill)"
        />
        <path
          d="M0 130C210 106 410 116 610 134C810 152 1030 114 1260 110C1450 106 1575 120 1680 128"
          stroke="#5D856B"
          strokeWidth="1.2"
          strokeOpacity="0.28"
        />

        <g fill="#274135">
          {FOREST_DISTANT_PINES.map((tree) => (
            <g
              key={tree.cx}
              className="sanctum-tree-sway sanctum-tree-sway-distant"
              opacity={tree.opacity}
              style={{
                animationDuration: tree.duration,
                animationDelay: tree.delay,
              }}
            >
              <path
                d={buildPinePath(tree.cx, tree.baseY, tree.height, tree.width)}
              />
            </g>
          ))}
        </g>

        <path
          d="M0 156C200 142 410 166 660 156C900 146 1120 138 1360 150C1500 157 1600 152 1680 146V200H0V156Z"
          fill="url(#sanctum-forest-front-hill)"
        />
        <path
          d="M0 156C200 142 410 166 660 156C900 146 1120 138 1360 150C1500 157 1600 152 1680 146"
          stroke="#76A37E"
          strokeWidth="1.4"
          strokeOpacity="0.34"
        />

        <g fill="#345746">
          {FOREST_FOREGROUND_PINES.map((tree) => (
            <g
              key={tree.cx}
              className={`sanctum-tree-sway sanctum-tree-sway-${tree.sway}`}
              opacity={tree.opacity}
              style={{
                animationDuration: tree.trunkDuration,
                animationDelay: tree.trunkDelay,
              }}
            >
              <path
                d={buildPineLowerPath(
                  tree.cx,
                  tree.baseY,
                  tree.height,
                  tree.width,
                )}
              />
              <path
                d={buildPineUpperPath(
                  tree.cx,
                  tree.baseY,
                  tree.height,
                  tree.width,
                )}
                className="sanctum-foliage-rustle"
                style={{
                  animationDuration: tree.foliageDuration,
                  animationDelay: tree.foliageDelay,
                }}
              />
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}

export function ThemeEmptyIllustration({ themeId }: { themeId: AppThemeId }) {
  if (themeId === 'ember') {
    return (
      <svg
        viewBox="0 0 120 100"
        fill="none"
        aria-hidden="true"
        className="h-24 w-28 pointer-events-none"
      >
        <circle cx="65" cy="33" r="24" fill="#E0A458" opacity="0.14" />
        <rect x="20" y="78" width="80" height="8" rx="2" fill="#382F25" />
        <rect x="28" y="48" width="12" height="30" rx="2" fill="#4A3027" />
        <rect x="42" y="54" width="10" height="24" rx="2" fill="#3D4631" />
        <rect x="78" y="50" width="12" height="28" rx="2" fill="#63452A" />
        <rect x="57" y="44" width="16" height="34" rx="3" fill="#F3EADB" />
        <path
          d="M65 20C70 27 72 31 72 35C72 39.2 68.8 42 65 42C61.2 42 58 39.2 58 35C58 31 60 27 65 20Z"
          fill="#E0A458"
        />
        <path
          d="M65 29C67 32.2 67.8 34 67.8 35.6C67.8 37.3 66.6 38.6 65 38.6C63.4 38.6 62.2 37.3 62.2 35.6C62.2 34 63 32.2 65 29Z"
          fill="#F3EADB"
        />
      </svg>
    )
  }

  if (themeId === 'meadow') {
    return (
      <svg
        viewBox="0 0 120 100"
        fill="none"
        aria-hidden="true"
        className="h-24 w-28 pointer-events-none"
      >
        <circle cx="88" cy="24" r="11" fill="#F1C95C" />
        <path
          d="M12 80L36.67 43L42.5 39.5L48 45.5L53.5 39.5L59.33 43L84 80H12Z"
          fill="#7A9178"
        />
        <path
          d="M36 44L48 26L60 44L53.5 40.5L48 46.5L42.5 40.5L36 44Z"
          fill="#FFFFFF"
        />
        <path
          d="M52 80L70.69 53.3L75.5 50.5L80 55L84.5 50.5L89.31 53.3L108 80H52Z"
          fill="#6D846C"
        />
        <path
          d="M70 54.3L80 40L90 54.3L84.5 51.5L80 56L75.5 51.5L70 54.3Z"
          fill="#FFFFFF"
        />
        <path
          d="M6 80C32 70 60 82 90 74C102 71 110 72 114 74V88H6V80Z"
          fill="#A8C28B"
        />
      </svg>
    )
  }

  if (themeId === 'sakura') {
    return (
      <svg
        viewBox="0 0 140 100"
        fill="none"
        aria-hidden="true"
        className="h-24 w-32 pointer-events-none"
      >
        {/* Minimalist flat-circle sakura circles behind branch */}
        <circle cx="96" cy="30" r="13" fill="#F7CBD7" />
        <circle cx="52" cy="48" r="10" fill="#F7CBD7" />
        {/* Tapered organic cocoa branch & lower fork */}
        <path
          d="M136 22C106 32 76 42 42 46C28 48 18 47 10 46C18 49 28 52 44 51C78 48 108 38 136 30Z"
          fill="#8A6D5E"
        />
        <path
          d="M92 36C76 49 60 61 42 70C58 64 76 54 96 40Z"
          fill="#8A6D5E"
        />
        {/* Flat circular blossoms + bud */}
        <circle cx="72" cy="34" r="11" fill="#E0789A" />
        <circle cx="114" cy="24" r="9.5" fill="#E0789A" />
        <circle cx="62" cy="60" r="9" fill="#E0789A" />
        <circle cx="12" cy="46" r="4.5" fill="#F7CBD7" />
        {/* Falling oval petals */}
        <ellipse
          cx="34"
          cy="76"
          rx="8"
          ry="4"
          fill="#F6C6D4"
          transform="rotate(-24 34 76)"
        />
        <ellipse
          cx="96"
          cy="74"
          rx="7.5"
          ry="3.6"
          fill="#E0789A"
          opacity="0.72"
          transform="rotate(20 96 74)"
        />
        <ellipse
          cx="70"
          cy="86"
          rx="7"
          ry="3.4"
          fill="#F6C6D4"
          transform="rotate(-14 70 86)"
        />
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 120 100"
      fill="none"
      aria-hidden="true"
      className="h-24 w-28 pointer-events-none"
    >
      <ellipse cx="60" cy="86" rx="34" ry="8" fill="#1F2D27" />
      <path
        d="M34 86C42 78 78 78 86 86"
        stroke="#283830"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M60 83C60 66 59 50 60 32"
        stroke="#8BBF8C"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M59 58C45 58 34 50 32 37C45 36 55 43 59 58Z"
        fill="#8BBF8C"
        opacity="0.88"
      />
      <path
        d="M56 56L40 43"
        stroke="#0F1714"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M60 46C74 44 85 36 88 23C74 23 64 31 60 46Z"
        fill="#9DCF9E"
      />
      <path
        d="M63 43L80 30"
        stroke="#0F1714"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="60" cy="24" r="3.5" fill="#E8D58E" opacity="0.85" />
    </svg>
  )
}

/**
 * Subtle hanging amber notched ribbon bookmark for Library Ember cards.
 * Tucked on the top-right edge so it never overlaps cover subjects, titles, or buttons.
 */
export function EmberCardRibbon({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <svg
      viewBox="0 0 14 22"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none absolute -top-[1px] right-2.5 z-10 h-4 w-2.5 drop-shadow"
    >
      <path d="M0 0H14V21L7 16L0 21V0Z" fill="#E0A458" />
    </svg>
  )
}

const VINE_LEAF_POSITIONS: ReadonlyArray<{ x: number; side: 'up' | 'down' }> = [
  { x: 18, side: 'up' },
  { x: 34, side: 'down' },
  { x: 50, side: 'up' },
  { x: 66, side: 'down' },
  { x: 82, side: 'up' },
]

interface FallbackCoverPalette {
  bg: string
  spine: string
  crease: string
  border: string
  monogram: string
  divider: string
  motif: string
}

const FALLBACK_COVER_PALETTES: Record<AppThemeId, FallbackCoverPalette> = {
  forest: {
    bg: 'linear-gradient(155deg, #1b2c25 0%, #121c18 100%)',
    spine: '#243a30',
    crease: '#0f1714',
    border: 'rgba(139, 191, 140, 0.2)',
    monogram: '#e2efe5',
    divider: 'rgba(139, 191, 140, 0.45)',
    motif: '#8bbf8c',
  },
  ember: {
    bg: 'linear-gradient(155deg, #2b2219 0%, #1c1611 100%)',
    spine: '#3b2e21',
    crease: '#14100c',
    border: 'rgba(224, 164, 88, 0.22)',
    monogram: '#f3e7d2',
    divider: 'rgba(224, 164, 88, 0.45)',
    motif: '#e0a458',
  },
  meadow: {
    bg: 'linear-gradient(155deg, #edf3e3 0%, #dfe8cf 100%)',
    spine: '#d3dfc1',
    crease: 'rgba(74, 107, 51, 0.18)',
    border: 'rgba(74, 107, 51, 0.2)',
    monogram: '#2a3d20',
    divider: 'rgba(74, 107, 51, 0.35)',
    motif: '#4a6b33',
  },
  sakura: {
    bg: 'linear-gradient(155deg, #fbecef 0%, #f4dde4 100%)',
    spine: '#efccd7',
    crease: 'rgba(166, 58, 99, 0.16)',
    border: 'rgba(166, 58, 99, 0.2)',
    monogram: '#562738',
    divider: 'rgba(166, 58, 99, 0.35)',
    motif: '#a63a63',
  },
}

function FallbackCoverMotifIcon({
  themeId,
  color,
}: {
  themeId: AppThemeId
  color: string
}) {
  if (themeId === 'ember') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 opacity-75">
        <path
          d="M12 3C15.2 7.4 17 9.9 17 12.8C17 15.8 14.8 18 12 18C9.2 18 7 15.8 7 12.8C7 9.9 8.8 7.4 12 3Z"
          fill={color}
        />
        <rect
          x="8.5"
          y="19"
          width="7"
          height="2.5"
          rx="1"
          fill={color}
          opacity="0.7"
        />
      </svg>
    )
  }

  if (themeId === 'meadow') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 opacity-70">
        <path d="M2.5 18L9.5 7L16.5 18H2.5Z" fill={color} />
        <path d="M12 18L16.5 11L21.5 18H12Z" fill={color} opacity="0.65" />
      </svg>
    )
  }

  if (themeId === 'sakura') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 opacity-70">
        <circle cx="12" cy="7" r="3.4" fill={color} />
        <circle cx="16.8" cy="10.5" r="3.4" fill={color} />
        <circle cx="15" cy="16.2" r="3.4" fill={color} />
        <circle cx="9" cy="16.2" r="3.4" fill={color} />
        <circle cx="7.2" cy="10.5" r="3.4" fill={color} />
        <circle cx="12" cy="12" r="2.1" fill="#FDF5F5" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 opacity-75">
      <path
        d="M19 5C11.5 5 5.5 9.2 5 19C14.8 18.5 19 12.5 19 5Z"
        fill={color}
      />
      <path
        d="M6.5 17.5L15.5 8.5"
        stroke="#121c18"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * Minimalist themed hardcover placeholder displaying only a 1–2 letter monogram
 * and subtle theme motif so the card title and author below are never duplicated.
 */
export function ThemeFallbackCover({
  themeId,
  title,
}: {
  themeId: AppThemeId
  title: string
}) {
  const palette = FALLBACK_COVER_PALETTES[themeId]
  const initials = getBookInitials(title)

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative flex h-full w-full select-none flex-col items-center justify-center overflow-hidden"
      style={{ background: palette.bg }}
    >
      <div
        className="absolute inset-y-0 left-0 w-[9px]"
        style={{ backgroundColor: palette.spine }}
      />
      <div
        className="absolute inset-y-0 left-[9px] w-px opacity-55"
        style={{ backgroundColor: palette.crease }}
      />
      <div
        className="absolute inset-[10px] left-[16px] rounded-[4px] border"
        style={{ borderColor: palette.border }}
      />
      <div className="relative flex flex-col items-center justify-center gap-2.5 pl-[6px]">
        {initials && (
          <span
            className="font-serif text-3xl font-semibold tracking-[0.12em] sm:text-4xl"
            style={{ color: palette.monogram }}
          >
            {initials}
          </span>
        )}
        <span
          className="h-px w-7 rounded-full"
          style={{ backgroundColor: palette.divider }}
        />
        <FallbackCoverMotifIcon themeId={themeId} color={palette.motif} />
      </div>
    </div>
  )
}

export function ThemeReadingProgress({
  themeId,
  percent,
  label,
}: {
  themeId: AppThemeId
  percent: number
  label: string
}) {
  const clamped = Math.round(Math.min(100, Math.max(0, percent)))

  if (themeId === 'ember') {
    return (
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="flex h-4 w-full items-center"
      >
        <div className="h-[4px] w-full overflow-hidden rounded-full bg-[#352B21]">
          <div
            className="h-full rounded-full bg-[#E0A458] transition-[width] duration-300"
            style={{ width: `${clamped}%` }}
          />
        </div>
      </div>
    )
  }

  if (themeId === 'meadow') {
    return (
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="flex h-4 w-full items-center"
      >
        <div className="h-[5px] w-full overflow-hidden rounded-full bg-[#DCE5D0]">
          <div
            className="h-full rounded-full bg-[#4A6B33] transition-[width] duration-300"
            style={{ width: `${clamped}%` }}
          />
        </div>
      </div>
    )
  }

  if (themeId === 'sakura') {
    return (
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="relative flex h-4 w-full items-center"
      >
        <div className="relative h-[4px] w-full rounded-full bg-[#F5E1E6]">
          <div
            className="h-full rounded-full bg-[#A63A63] transition-[width] duration-300"
            style={{ width: `${clamped}%` }}
          />
          {clamped > 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 h-[9px] w-[9px] rounded-full bg-[#E27A9B] shadow-[0_0_0_2px_rgba(255,255,255,0.9)]"
              style={{
                left: `${clamped}%`,
                transform: 'translate(-50%, -50%)',
              }}
            />
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className="relative flex h-5 w-full items-center"
    >
      <div className="relative h-[3px] w-full rounded-full bg-forest-track">
        <div
          className="h-full rounded-full bg-forest-accent transition-[width] duration-300"
          style={{ width: `${clamped}%` }}
        />
        {VINE_LEAF_POSITIONS.map((leaf) => {
          if (clamped < leaf.x) return null
          return (
            <svg
              key={leaf.x}
              viewBox="0 0 12 10"
              fill="none"
              aria-hidden="true"
              className={`pointer-events-none absolute h-[9px] w-[11px] -translate-x-1/2 ${
                leaf.side === 'up' ? '-top-[8px]' : 'top-[2px] scale-y-[-1]'
              }`}
              style={{ left: `${leaf.x}%` }}
            >
              <path
                d="M1 9C1 3.5 5 1 11 1C11 6 7.5 9 1 9Z"
                fill="#8BBF8C"
              />
            </svg>
          )
        })}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 h-[6px] w-[6px] -translate-y-1/2 rounded-full ${
            clamped === 0
              ? 'left-0 bg-forest-border'
              : clamped >= 100
                ? '-translate-x-1/2 bg-forest-firefly shadow-[0_0_6px_rgba(232,213,142,0.55)]'
                : '-translate-x-1/2 bg-forest-accent-hover'
          }`}
          style={clamped === 0 ? undefined : { left: `${clamped}%` }}
        />
      </div>
    </div>
  )
}
