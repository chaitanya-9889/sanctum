import type { CSSProperties } from 'react'
import type { AppThemeId } from '../theme/appThemes'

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

interface FireflySpec {
  left: string
  top: string
  size: number
  path: FireflyPath
  driftDuration: string
  driftDelay: string
  glowDuration: string
  glowDelay: string
  distant?: boolean
  hideMobile?: boolean
}

const FIREFLY_PATH_CLASS: Record<FireflyPath, string> = {
  a: 'sanctum-firefly-path-a',
  b: 'sanctum-firefly-path-b',
  c: 'sanctum-firefly-path-c',
  header: 'sanctum-firefly-path-header',
}

function FireflyDot({ dot }: { dot: FireflySpec }) {
  return (
    <span
      className={`sanctum-firefly-drift ${FIREFLY_PATH_CLASS[dot.path]}${dot.hideMobile ? ' hidden sm:block' : ''}`}
      style={{
        left: dot.left,
        top: dot.top,
        opacity: dot.distant ? 0.72 : undefined,
        animationDuration: dot.driftDuration,
        animationDelay: dot.driftDelay,
      }}
    >
      <span
        className="sanctum-firefly-core"
        style={{
          width: `${dot.size}px`,
          height: `${dot.size}px`,
          boxShadow: dot.distant
            ? '0 0 6px 1px rgba(232, 213, 142, 0.42), 0 0 12px 3px rgba(232, 213, 142, 0.16)'
            : undefined,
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
  // Upper-center-left sky
  {
    left: '36%',
    top: '15%',
    size: 3,
    path: 'c',
    driftDuration: '12.4s',
    driftDelay: '-3.1s',
    glowDuration: '5.3s',
    glowDelay: '-1.6s',
  },
  // Upper-right-center sky (distant)
  {
    left: '72%',
    top: '21%',
    size: 2.5,
    path: 'b',
    driftDuration: '14.3s',
    driftDelay: '-8.2s',
    glowDuration: '6.7s',
    glowDelay: '-4.2s',
    distant: true,
    hideMobile: true,
  },
  // Far mid-left edge
  {
    left: '6%',
    top: '39%',
    size: 3.5,
    path: 'a',
    driftDuration: '11.1s',
    driftDelay: '-5.4s',
    glowDuration: '4.9s',
    glowDelay: '-2.3s',
  },
  // Lower-left near trees (distant)
  {
    left: '14%',
    top: '68%',
    size: 2.5,
    path: 'c',
    driftDuration: '13.7s',
    driftDelay: '-9.6s',
    glowDuration: '5.8s',
    glowDelay: '-3.5s',
    distant: true,
    hideMobile: true,
  },
  // Low center-left just above treeline
  {
    left: '43%',
    top: '82%',
    size: 3,
    path: 'b',
    driftDuration: '10.6s',
    driftDelay: '-4.1s',
    glowDuration: '6.1s',
    glowDelay: '-0.8s',
  },
  // Far mid-right edge
  {
    left: '89%',
    top: '57%',
    size: 3.5,
    path: 'a',
    driftDuration: '12.9s',
    driftDelay: '-6.9s',
    glowDuration: '4.4s',
    glowDelay: '-2.8s',
  },
  // Low right tucked close to the pine cluster
  {
    left: '79%',
    top: '77%',
    size: 3,
    path: 'c',
    driftDuration: '14.8s',
    driftDelay: '-7.5s',
    glowDuration: '6.5s',
    glowDelay: '-3.9s',
  },
  // Very low far-right inside/above pines (distant)
  {
    left: '93%',
    top: '86%',
    size: 2.5,
    path: 'b',
    driftDuration: '11.8s',
    driftDelay: '-2.7s',
    glowDuration: '5.1s',
    glowDelay: '-1.4s',
    distant: true,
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

const DRIFTING_PETALS: ReadonlyArray<{
  right: string
  top: string
  rx: number
  ry: number
  color: string
  opacity: number
  rot: string
  duration: string
  delay: string
}> = [
  { right: '14%', top: '22%', rx: 12, ry: 5.8, color: '#F6C6D4', opacity: 0.92, rot: '-26deg', duration: '9.5s', delay: '0s' },
  { right: '25%', top: '27%', rx: 10.5, ry: 5.2, color: '#E0789A', opacity: 0.78, rot: '-14deg', duration: '11.2s', delay: '1.4s' },
  { right: '34%', top: '31%', rx: 13, ry: 6.2, color: '#F6C6D4', opacity: 0.88, rot: '-38deg', duration: '10.6s', delay: '0.6s' },
  { right: '8%', top: '35%', rx: 11, ry: 5.4, color: '#E0789A', opacity: 0.72, rot: '24deg', duration: '12.1s', delay: '2.2s' },
  { right: '42%', top: '38%', rx: 10, ry: 5, color: '#F6C6D4', opacity: 0.85, rot: '-22deg', duration: '11.8s', delay: '3.1s' },
  { right: '20%', top: '42%', rx: 12.5, ry: 6, color: '#E0789A', opacity: 0.74, rot: '32deg', duration: '10.2s', delay: '1.1s' },
  { right: '30%', top: '47%', rx: 11.5, ry: 5.5, color: '#F6C6D4', opacity: 0.88, rot: '-42deg', duration: '12.8s', delay: '2.7s' },
  { right: '12%', top: '50%', rx: 10.5, ry: 5.2, color: '#F6C6D4', opacity: 0.82, rot: '18deg', duration: '11.5s', delay: '0.9s' },
  { right: '48%', top: '52%', rx: 13.5, ry: 6.5, color: '#E0789A', opacity: 0.68, rot: '-30deg', duration: '12.4s', delay: '3.5s' },
  { right: '24%', top: '58%', rx: 11, ry: 5.3, color: '#F6C6D4', opacity: 0.86, rot: '-12deg', duration: '10.8s', delay: '1.9s' },
  { right: '38%', top: '61%', rx: 12, ry: 5.8, color: '#E0789A', opacity: 0.7, rot: '40deg', duration: '11.9s', delay: '0.4s' },
  { right: '15%', top: '65%', rx: 10, ry: 5, color: '#E0789A', opacity: 0.68, rot: '-20deg', duration: '13.2s', delay: '2.5s' },
  { right: '54%', top: '67%', rx: 12.5, ry: 6, color: '#F6C6D4', opacity: 0.84, rot: '-34deg', duration: '10.4s', delay: '1.6s' },
  { right: '28%', top: '72%', rx: 11, ry: 5.4, color: '#E0789A', opacity: 0.66, rot: '16deg', duration: '12.2s', delay: '3s' },
  { right: '44%', top: '76%', rx: 13, ry: 6.2, color: '#F6C6D4', opacity: 0.82, rot: '-28deg', duration: '11.1s', delay: '0.8s' },
  { right: '62%', top: '79%', rx: 10.5, ry: 5.2, color: '#E0789A', opacity: 0.64, rot: '26deg', duration: '12.6s', delay: '2.1s' },
  { right: '18%', top: '82%', rx: 12, ry: 5.8, color: '#F6C6D4', opacity: 0.86, rot: '-44deg', duration: '10.9s', delay: '1.3s' },
  { right: '36%', top: '86%', rx: 11, ry: 5.2, color: '#E0789A', opacity: 0.68, rot: '12deg', duration: '11.7s', delay: '2.9s' },
]

const RESTING_BOTTOM_PETALS: ReadonlyArray<{
  cx: number
  cy: number
  rx: number
  ry: number
  rot: number
  fill: string
  opacity: number
}> = [
  { cx: 140, cy: 52, rx: 14, ry: 6.2, rot: -14, fill: '#F6C6D4', opacity: 0.9 },
  { cx: 310, cy: 58, rx: 11.5, ry: 5.2, rot: 18, fill: '#E0789A', opacity: 0.65 },
  { cx: 540, cy: 56, rx: 13, ry: 5.8, rot: -20, fill: '#F6C6D4', opacity: 0.84 },
  { cx: 780, cy: 60, rx: 12, ry: 5.4, rot: 14, fill: '#E0789A', opacity: 0.6 },
  { cx: 1010, cy: 54, rx: 13.5, ry: 6, rot: -10, fill: '#F6C6D4', opacity: 0.88 },
  { cx: 1210, cy: 59, rx: 11.5, ry: 5.3, rot: 22, fill: '#E0789A', opacity: 0.68 },
  { cx: 1355, cy: 50, rx: 13, ry: 5.8, rot: -18, fill: '#F6C6D4', opacity: 0.9 },
]

const SUN_RAY_ANGLES: ReadonlyArray<number> = [
  0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330,
]

export function ThemeLibraryBackdrop({ themeId }: { themeId: AppThemeId }) {
  if (themeId === 'ember') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
        {/* Longer hanging pendant lamp anchored clear of the centered empty-state card */}
        <svg
          viewBox="0 0 260 390"
          preserveAspectRatio="xMidYMin meet"
          fill="none"
          className="absolute right-[4%] top-[64px] h-auto w-[clamp(140px,18vw,250px)] overflow-visible sm:right-[7%] sm:top-[72px] lg:right-[10%]"
        >
          <defs>
            <linearGradient
              id="ember-lamp-cone"
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor="#F0B860" stopOpacity="0.24" />
              <stop offset="48%" stopColor="#F0B860" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#F0B860" stopOpacity="0" />
            </linearGradient>
            <radialGradient
              id="ember-bulb-halo"
              cx="50%"
              cy="50%"
              r="50%"
              gradientUnits="objectBoundingBox"
            >
              <stop offset="0%" stopColor="#F7D188" stopOpacity="0.38" />
              <stop offset="55%" stopColor="#E0A458" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#E0A458" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Cord extends slightly past y=0 to tuck seamlessly behind the ~61px header border */}
          <line
            x1="130"
            y1="-24"
            x2="130"
            y2="142"
            stroke="#9E9384"
            strokeWidth="3"
          />

          {/* Breathing warm downward light cone and bulb halo */}
          <g className="sanctum-lamp-glow">
            <polygon
              points="76,194 184,194 252,386 8,386"
              fill="url(#ember-lamp-cone)"
            />
            <ellipse
              cx="130"
              cy="208"
              rx="66"
              ry="46"
              fill="url(#ember-bulb-halo)"
            />
          </g>

          {/* Metallic cord cap / socket */}
          <rect x="122" y="131" width="16" height="12" rx="3" fill="#B98A49" />
          <rect x="118" y="140" width="24" height="5" rx="2" fill="#8E6733" />

          {/* Warm amber dome shade with dimensional inner rim */}
          <path
            d="M72 196C72 162 96 140 130 140C164 140 188 162 188 196H72Z"
            fill="#E0A458"
          />
          <ellipse cx="130" cy="196" rx="58" ry="8" fill="#B97D38" />
          <ellipse
            cx="130"
            cy="196"
            rx="51"
            ry="4.5"
            fill="#7D4E20"
            opacity="0.45"
          />

          {/* Glowing cream bulb */}
          <ellipse
            cx="130"
            cy="205"
            rx="22"
            ry="10"
            fill="#FBE4B0"
            className="sanctum-lamp-bulb"
          />
        </svg>

        {/* Shadowed minimalist flat books on the bottom-left (hidden on narrow phones) */}
        <svg
          viewBox="0 0 180 130"
          preserveAspectRatio="xMinYMax meet"
          fill="none"
          className="absolute bottom-[22px] left-[4%] hidden h-auto w-[clamp(115px,15vw,185px)] opacity-45 sm:bottom-[28px] sm:left-[6%] sm:block"
        >
          <rect x="6" y="48" width="28" height="82" rx="1" fill="#3A2E24" />
          <rect x="40" y="30" width="30" height="100" rx="1" fill="#464530" />
          <rect x="76" y="58" width="26" height="72" rx="1" fill="#593225" />
          <rect x="108" y="42" width="32" height="88" rx="1" fill="#634828" />
        </svg>

        {/* Minimalist flat solid book blocks anchored flush on the right shelf */}
        <svg
          viewBox="0 0 460 130"
          preserveAspectRatio="xMaxYMax meet"
          fill="none"
          className="absolute bottom-[22px] right-[4%] h-auto w-[clamp(240px,42vw,520px)] sm:bottom-[28px] sm:right-[6%]"
        >
          {/* Group 1: 5 upright flat blocks */}
          <rect x="10" y="34" width="32" height="96" rx="1" fill="#8E4A32" />
          <rect x="48" y="54" width="26" height="76" rx="1" fill="#6E6C47" />
          <rect x="80" y="18" width="36" height="112" rx="1" fill="#AE7A3C" />
          <rect x="122" y="42" width="28" height="88" rx="1" fill="#4B3C2E" />
          <rect x="156" y="50" width="24" height="80" rx="1" fill="#8E4A32" />

          {/* Group 2: 3 upright flat blocks */}
          <rect x="244" y="42" width="28" height="88" rx="1" fill="#6E6C47" />
          <rect x="278" y="62" width="30" height="68" rx="1" fill="#AE7A3C" />
          <rect x="314" y="24" width="32" height="106" rx="1" fill="#8E4A32" />

          {/* Group 3: horizontal stack of 3 flat solid blocks */}
          <rect x="362" y="112" width="84" height="18" rx="1" fill="#4B3C2E" />
          <rect x="366" y="94" width="76" height="17" rx="1" fill="#AE7A3C" />
          <rect x="374" y="77" width="60" height="16" rx="1" fill="#A17036" />
        </svg>

        {/* Minimalist flat horizontal shelf bar */}
        <div className="absolute inset-x-4 bottom-3 h-[10px] rounded-sm bg-[#4D3D2E] sm:inset-x-6 sm:bottom-4 sm:h-[12px]" />
      </div>
    )
  }

  if (themeId === 'meadow') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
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

        {/* Upper-right sky sun with subtle warm aura and rotating minimalist rays */}
        <svg
          viewBox="0 0 200 200"
          fill="none"
          className="absolute right-[3.5%] top-[132px] h-auto w-[clamp(96px,11vw,148px)] sm:right-[5.5%] sm:top-[144px]"
        >
          <defs>
            <radialGradient
              id="meadow-sun-glow"
              cx="50%"
              cy="50%"
              r="50%"
              gradientUnits="objectBoundingBox"
            >
              <stop offset="0%" stopColor="#F1C95C" stopOpacity="0.22" />
              <stop offset="55%" stopColor="#F1C95C" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#F1C95C" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle
            cx="100"
            cy="100"
            r="78"
            fill="url(#meadow-sun-glow)"
            className="sanctum-sun-glow"
          />
          <g className="sanctum-sun-rays">
            {SUN_RAY_ANGLES.map((angle) => {
              const isPrimary = angle % 60 === 0
              return (
                <line
                  key={angle}
                  x1="100"
                  y1="54"
                  x2="100"
                  y2={isPrimary ? '32' : '40'}
                  stroke="#F1C95C"
                  strokeWidth={isPrimary ? '4.5' : '3.5'}
                  strokeLinecap="round"
                  opacity={isPrimary ? '0.85' : '0.6'}
                  transform={`rotate(${angle} 100 100)`}
                />
              )
            })}
          </g>
          <circle cx="100" cy="100" r="34" fill="#F1C95C" />
        </svg>

        {/* Twin snow-capped mountains (bottom-right, locked aspect ratio) */}
        <svg
          viewBox="0 0 760 500"
          preserveAspectRatio="xMaxYMax meet"
          fill="none"
          className="absolute bottom-[28px] right-[2vw] h-auto max-h-[68vh] w-[clamp(300px,50vw,700px)] sm:bottom-[36px] sm:right-[4vw]"
        >
          <polygon points="35,500 295,120 555,500" fill="#849B7F" />
          <polygon
            points="295,120 227,219 266,204 295,232 325,205 363,219"
            fill="#FFFFFF"
          />
          <polygon points="265,500 505,215 745,500" fill="#6F886B" />
          <polygon
            points="505,215 449,281 482,270 505,296 528,270 561,281"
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
        {/* Bold tapered cherry branch starting just below the header bar (locked ratio) */}
        <svg
          viewBox="0 0 520 340"
          preserveAspectRatio="xMaxYMin meet"
          fill="none"
          className="absolute right-0 top-[64px] h-auto w-[clamp(280px,42vw,620px)] opacity-95 sm:top-[72px]"
        >
          {/* Back layer blush circles nestled softly behind branches */}
          <circle cx="416" cy="62" r="26" fill="#F7CBD7" />
          <circle cx="296" cy="86" r="24" fill="#F7CBD7" />
          <circle cx="158" cy="78" r="18" fill="#F7CBD7" />
          <circle cx="278" cy="178" r="23" fill="#F7CBD7" />
          <circle cx="490" cy="56" r="22" fill="#F7CBD7" />

          {/* Connecting blossom stems */}
          <g stroke="#8A6D5E" strokeWidth="2.5" strokeLinecap="round">
            <line x1="214" y1="88" x2="214" y2="72" />
            <line x1="184" y1="86" x2="184" y2="98" />
            <line x1="330" y1="90" x2="330" y2="74" />
            <line x1="452" y1="74" x2="452" y2="78" />
            <line x1="322" y1="138" x2="318" y2="158" />
            <line x1="246" y1="186" x2="244" y2="198" />
            <line x1="462" y1="126" x2="486" y2="118" />
          </g>

          {/* Main tapered organic branch entering flush from right edge */}
          <path
            d="M520 52C448 58 388 82 324 88C252 95 190 82 122 82C190 87 252 106 326 102C390 98 448 80 520 76Z"
            fill="#8A6D5E"
          />
          {/* Prominent curved lower-left forked sub-branch */}
          <path
            d="M396 86C350 120 302 154 252 184C224 200 206 214 186 224C208 216 230 204 260 190C316 162 368 128 412 92Z"
            fill="#8A6D5E"
          />
          {/* Short downward twig on lower-right side of fork */}
          <path
            d="M416 80C432 100 448 118 468 138C452 116 438 96 426 78Z"
            fill="#8A6D5E"
          />
          {/* Delicate upward spur */}
          <path
            d="M298 92C282 74 270 60 256 46C268 62 278 76 289 93Z"
            fill="#8A6D5E"
          />

          {/* Foreground solid flat circular blossoms (alternating rose & blush) */}
          <circle cx="214" cy="72" r="22" fill="#E0789A" />
          <circle cx="184" cy="98" r="14" fill="#E0789A" />
          <circle cx="258" cy="48" r="16" fill="#F7CBD7" />
          <circle cx="330" cy="74" r="20" fill="#E0789A" />
          <circle cx="452" cy="78" r="20" fill="#E0789A" />
          <circle cx="318" cy="158" r="19" fill="#E0789A" />
          <circle cx="244" cy="198" r="15" fill="#E0789A" />
          <circle cx="206" cy="216" r="13" fill="#F7CBD7" />
          <circle cx="466" cy="134" r="17" fill="#F7CBD7" />

          {/* Small buds */}
          <circle cx="122" cy="82" r="7" fill="#F7CBD7" />
          <circle cx="240" cy="34" r="6.5" fill="#E0789A" />
          <circle cx="486" cy="118" r="8" fill="#E0789A" />
        </svg>

        {/* 18 clearly visible tilted oval petals cascading diagonally */}
        {DRIFTING_PETALS.map((petal, idx) => (
          <svg
            key={idx}
            viewBox="0 0 32 18"
            fill="none"
            className="sanctum-petal"
            style={
              {
                right: petal.right,
                top: petal.top,
                width: `${Math.round(petal.rx * 2.4)}px`,
                height: `${Math.round(petal.ry * 2.4)}px`,
                opacity: petal.opacity,
                animationDuration: petal.duration,
                animationDelay: petal.delay,
                '--petal-rot': petal.rot,
              } as CSSProperties
            }
          >
            <ellipse
              cx="16"
              cy="9"
              rx={petal.rx}
              ry={petal.ry}
              fill={petal.color}
            />
          </svg>
        ))}

        {/* 7 resting tilted oval petals low along the bottom edge */}
        <svg
          viewBox="0 0 1440 76"
          preserveAspectRatio="xMidYMax slice"
          fill="none"
          className="absolute inset-x-0 bottom-0 h-[60px] w-full sm:h-[76px]"
        >
          {RESTING_BOTTOM_PETALS.map((p, idx) => (
            <ellipse
              key={idx}
              cx={p.cx}
              cy={p.cy}
              rx={p.rx}
              ry={p.ry}
              fill={p.fill}
              opacity={p.opacity}
              transform={`rotate(${p.rot} ${p.cx} ${p.cy})`}
            />
          ))}
        </svg>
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
            <stop offset="52%" stopColor="#141F1A" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#141F1A" stopOpacity="0.54" />
          </linearGradient>
          <linearGradient
            id="sanctum-forest-back-hill"
            x1="0"
            y1="0"
            x2="0"
            y2="1"
          >
            <stop offset="0%" stopColor="#16241D" stopOpacity="0.62" />
            <stop offset="68%" stopColor="#121D18" stopOpacity="0.86" />
            <stop offset="100%" stopColor="#0F1714" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient
            id="sanctum-forest-front-hill"
            x1="0"
            y1="0"
            x2="0"
            y2="1"
          >
            <stop offset="0%" stopColor="#1A2821" stopOpacity="0.86" />
            <stop offset="65%" stopColor="#131F19" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#0F1714" stopOpacity="0.99" />
          </linearGradient>
        </defs>

        <rect width="1680" height="200" fill="url(#sanctum-forest-mist)" />

        <path
          d="M0 130C210 106 410 116 610 134C810 152 1030 114 1260 110C1450 106 1575 120 1680 128V200H0V130Z"
          fill="url(#sanctum-forest-back-hill)"
        />

        <g fill="#15221C">
          <path d={buildPinePath(250, 164, 72, 22)} opacity="0.54" />
          <path d={buildPinePath(286, 164, 58, 18)} opacity="0.5" />
          <path d={buildPinePath(495, 170, 62, 19)} opacity="0.52" />
          <path d={buildPinePath(696, 172, 54, 17)} opacity="0.5" />
          <path d={buildPinePath(726, 172, 66, 20)} opacity="0.58" />
          <path d={buildPinePath(1016, 168, 58, 18)} opacity="0.54" />
          <path d={buildPinePath(1288, 164, 74, 22)} opacity="0.58" />
          <path d={buildPinePath(1326, 164, 58, 18)} opacity="0.5" />
        </g>

        <path
          d="M0 156C200 142 410 166 660 156C900 146 1120 138 1360 150C1500 157 1600 152 1680 146V200H0V156Z"
          fill="url(#sanctum-forest-front-hill)"
        />

        <g fill="#1C2E25">
          <path d={buildPinePath(184, 200, 118, 38)} opacity="0.84" />
          <path d={buildPinePath(226, 200, 88, 29)} opacity="0.76" />
          <path d={buildPinePath(596, 200, 76, 25)} opacity="0.76" />
          <path d={buildPinePath(1086, 200, 82, 27)} opacity="0.78" />
          <path d={buildPinePath(1408, 200, 98, 32)} opacity="0.78" />
          <path d={buildPinePath(1454, 200, 124, 40)} opacity="0.85" />
          <path d={buildPinePath(1498, 200, 88, 29)} opacity="0.76" />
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
        <circle cx="60" cy="36" r="24" fill="#E0A458" opacity="0.14" />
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
        <path d="M12 80L48 26L84 80H12Z" fill="#7A9178" />
        <path
          d="M36 44L48 26L60 44L53.5 40.5L48 46.5L42.5 40.5L36 44Z"
          fill="#FFFFFF"
        />
        <path d="M52 80L80 40L108 80H52Z" fill="#6D846C" />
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
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 h-[9px] w-[9px] rounded-full bg-[#E27A9B] shadow-[0_0_0_2px_rgba(255,255,255,0.9)]"
            style={{
              left: clamped === 0 ? '0px' : `${clamped}%`,
              transform:
                clamped === 0 ? 'translateY(-50%)' : 'translate(-50%, -50%)',
            }}
          />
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
