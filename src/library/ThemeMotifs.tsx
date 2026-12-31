import type { AppThemeId } from '../theme/appThemes'

/**
 * Pure inline SVG / CSS decorative motifs for Sanctum's Library view across
 * Forest Study, Library Ember, and Plum Ink. Zero external images or CDN URLs.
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

  if (themeId === 'plum') {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 pointer-events-none ${className}`}
      >
        <rect width="64" height="64" rx="16" fill="#221B2B" />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="14.5"
          stroke="#392E47"
          strokeWidth="2"
        />
        <path
          d="M49 13C35 13 21 24 19 42L27 42C38 40 49 28 49 13Z"
          fill="#E58FA3"
        />
        <path
          d="M15 51L44 19"
          stroke="#EEE8F4"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M32 31L26 27M37 25L32 22"
          stroke="#16111C"
          strokeWidth="2"
          strokeLinecap="round"
        />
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

const FIREFLIES: ReadonlyArray<{
  left: string
  top: string
  size: number
  duration: string
  delay: string
}> = [
  { left: '12%', top: '36%', size: 4, duration: '7.5s', delay: '0s' },
  { left: '29%', top: '68%', size: 3, duration: '9.2s', delay: '1.8s' },
  { left: '48%', top: '28%', size: 4, duration: '8.4s', delay: '3.1s' },
  { left: '67%', top: '62%', size: 3, duration: '10.1s', delay: '0.9s' },
  { left: '84%', top: '34%', size: 3.5, duration: '8.8s', delay: '2.4s' },
]

const STARS: ReadonlyArray<{
  left: string
  top: string
  size: number
  duration: string
  delay: string
}> = [
  { left: '20%', top: '28%', size: 2.5, duration: '5.6s', delay: '0.4s' },
  { left: '34%', top: '62%', size: 2, duration: '6.8s', delay: '1.9s' },
  { left: '52%', top: '24%', size: 3, duration: '7.4s', delay: '0.8s' },
  { left: '64%', top: '58%', size: 2, duration: '6.1s', delay: '2.7s' },
  { left: '78%', top: '30%', size: 2.5, duration: '7.9s', delay: '1.2s' },
  { left: '89%', top: '66%', size: 2, duration: '5.9s', delay: '3.3s' },
]

export function ThemeHeaderAmbient({ themeId }: { themeId: AppThemeId }) {
  if (themeId === 'ember') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {/* Warm radial glow from hanging pendant lamp */}
        <div
          className="sanctum-lamp-glow absolute right-8 -top-10 h-44 w-56 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(224,164,88,0.42) 0%, rgba(224,164,88,0.08) 48%, rgba(23,19,15,0) 76%)',
          }}
        />
        {/* Minimal hanging pendant reading lamp */}
        <svg
          viewBox="0 0 60 64"
          fill="none"
          className="absolute right-12 top-0 hidden h-14 w-14 opacity-80 sm:block"
        >
          <line x1="30" y1="0" x2="30" y2="20" stroke="#4D4032" strokeWidth="1.6" />
          <path d="M18 32C18 24 23 19 30 19C37 19 42 24 42 32H18Z" fill="#2B241C" stroke="#5A4B3A" strokeWidth="1.5" />
          <circle cx="30" cy="33" r="4" fill="#F2C97D" />
        </svg>
      </div>
    )
  }

  if (themeId === 'plum') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {/* Pale cream crescent moon */}
        <svg
          viewBox="0 0 40 40"
          fill="none"
          className="absolute right-10 top-2.5 h-8 w-8 opacity-75 sm:right-20 sm:h-9 sm:w-9"
        >
          <path
            d="M27.5 25.8C22.2 26.8 17 23.3 16 18C15.1 13.6 17.3 9.2 21.1 7.2C14.7 6.8 9 11.7 8.5 18.2C8 24.9 13 30.8 19.8 31.3C24 31.6 27.9 29.7 30.3 26.5C29.4 26.4 28.4 26.2 27.5 25.8Z"
            fill="#F3E8C8"
          />
        </svg>
        {STARS.map((star, idx) => (
          <span
            key={idx}
            className="sanctum-star"
            style={{
              left: star.left,
              top: star.top,
              width: `${star.size}px`,
              height: `${star.size}px`,
              animationDuration: star.duration,
              animationDelay: star.delay,
            }}
          />
        ))}
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {FIREFLIES.map((dot, idx) => (
        <span
          key={idx}
          className="sanctum-firefly"
          style={{
            left: dot.left,
            top: dot.top,
            width: `${dot.size}px`,
            height: `${dot.size}px`,
            animationDuration: dot.duration,
            animationDelay: dot.delay,
          }}
        />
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

export function ThemeLibraryBackdrop({ themeId }: { themeId: AppThemeId }) {
  if (themeId === 'ember') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-0 h-[116px] overflow-hidden select-none sm:h-[144px]"
      >
        {/* Left standing muted books (fixed true aspect ratio, never stretched) */}
        <svg
          viewBox="0 0 180 112"
          preserveAspectRatio="xMinYMax meet"
          fill="none"
          className="absolute bottom-3 left-3 h-[84px] w-[135px] opacity-85 sm:bottom-4 sm:left-10 sm:h-[108px] sm:w-[174px]"
        >
          <rect x="8" y="32" width="24" height="80" rx="2" fill="#4A3027" />
          <rect x="36" y="16" width="20" height="96" rx="2" fill="#3D4631" />
          <rect x="60" y="42" width="28" height="70" rx="2" fill="#63452A" />
          <rect x="92" y="24" width="22" height="88" rx="2" fill="#523A2B" />
          <rect x="118" y="48" width="18" height="64" rx="2" fill="#4B3B24" />
          <rect x="12" y="46" width="16" height="3" rx="1" fill="#7D5849" opacity="0.55" />
          <rect x="40" y="32" width="12" height="3" rx="1" fill="#677555" opacity="0.55" />
          <rect x="96" y="40" width="14" height="3" rx="1" fill="#7E5D46" opacity="0.55" />
        </svg>

        {/* Subtle mid-left distant shelf books on wide viewports only */}
        <svg
          viewBox="0 0 92 78"
          preserveAspectRatio="xMidYMax meet"
          fill="none"
          className="absolute bottom-4 left-[38%] hidden h-[68px] w-[80px] opacity-45 xl:block"
        >
          <rect x="8" y="24" width="20" height="54" rx="2" fill="#403227" />
          <rect x="32" y="10" width="24" height="68" rx="2" fill="#393D2D" />
          <rect x="60" y="32" width="18" height="46" rx="2" fill="#543A29" />
        </svg>

        {/* Right horizontal stack of 3 books (fixed true aspect ratio, never stretched) */}
        <svg
          viewBox="0 0 170 76"
          preserveAspectRatio="xMaxYMax meet"
          fill="none"
          className="absolute bottom-3 right-3 h-[56px] w-[125px] opacity-85 sm:bottom-4 sm:right-10 sm:h-[74px] sm:w-[166px]"
        >
          <rect x="12" y="54" width="146" height="22" rx="3" fill="#4A3027" />
          <rect x="26" y="32" width="122" height="21" rx="3" fill="#3D4631" />
          <rect x="40" y="12" width="100" height="19" rx="3" fill="#63452A" />
          <rect x="22" y="63" width="126" height="3" rx="1" fill="#7D5849" opacity="0.5" />
        </svg>

        {/* Continuous wooden shelf plank spanning edge-to-edge */}
        <div
          className="absolute inset-x-0 bottom-0 h-3 border-t border-[#463728]/90 sm:h-4"
          style={{
            background: 'linear-gradient(180deg, #2E241A 0%, #211A13 100%)',
          }}
        />
      </div>
    )
  }

  if (themeId === 'plum') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-0 h-[116px] overflow-hidden select-none sm:h-[164px]"
      >
        <svg
          viewBox="0 0 1440 180"
          preserveAspectRatio="none"
          fill="none"
          className="h-full w-full"
        >
          <defs>
            <linearGradient id="sanctum-plum-mist" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16111C" stopOpacity="0" />
              <stop offset="100%" stopColor="#1E1727" stopOpacity="0.45" />
            </linearGradient>
            <linearGradient id="sanctum-plum-back" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E1626" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#16111C" stopOpacity="0.96" />
            </linearGradient>
            <linearGradient id="sanctum-plum-front" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#261D31" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#1A1422" stopOpacity="0.98" />
            </linearGradient>
          </defs>
          <rect width="1440" height="180" fill="url(#sanctum-plum-mist)" />
          <path
            d="M0 94C220 56 420 120 680 88C940 58 1160 64 1440 98V180H0V94Z"
            fill="url(#sanctum-plum-back)"
          />
          <path
            d="M0 126C240 106 460 146 740 122C1020 98 1220 112 1440 128V180H0V126Z"
            fill="url(#sanctum-plum-front)"
          />
        </svg>
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-0 h-[132px] overflow-hidden select-none sm:h-[192px]"
    >
      {/* Single panoramic SVG (xMidYMax slice keeps all pines strictly 1:1 unstretched
          across ultrawide, desktop, tablet, and phone viewports). */}
      <svg
        viewBox="0 0 1680 200"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
        className="h-full w-full"
      >
        <defs>
          <linearGradient id="sanctum-forest-mist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0F1714" stopOpacity="0" />
            <stop offset="52%" stopColor="#141F1A" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#141F1A" stopOpacity="0.54" />
          </linearGradient>
          <linearGradient id="sanctum-forest-back-hill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#16241D" stopOpacity="0.62" />
            <stop offset="68%" stopColor="#121D18" stopOpacity="0.86" />
            <stop offset="100%" stopColor="#0F1714" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id="sanctum-forest-front-hill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1A2821" stopOpacity="0.86" />
            <stop offset="65%" stopColor="#131F19" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#0F1714" stopOpacity="0.99" />
          </linearGradient>
        </defs>

        {/* 1. Soft rising ground mist */}
        <rect width="1680" height="200" fill="url(#sanctum-forest-mist)" />

        {/* 2. Distant rolling back ridge */}
        <path
          d="M0 130C210 106 410 116 610 134C810 152 1030 114 1260 110C1450 106 1575 120 1680 128V200H0V130Z"
          fill="url(#sanctum-forest-back-hill)"
        />

        {/* 3. Back-ridge distant pines (8 trees in sparse uneven clusters; bases tuck behind front hill) */}
        <g fill="#15221C">
          {/* Left-outer pair */}
          <path d={buildPinePath(250, 164, 72, 22)} opacity="0.54" />
          <path d={buildPinePath(286, 164, 58, 18)} opacity="0.5" />
          {/* Left-inner lone pine */}
          <path d={buildPinePath(495, 170, 62, 19)} opacity="0.52" />
          {/* Center-left pair */}
          <path d={buildPinePath(696, 172, 54, 17)} opacity="0.5" />
          <path d={buildPinePath(726, 172, 66, 20)} opacity="0.58" />
          {/* Center-right lone pine */}
          <path d={buildPinePath(1016, 168, 58, 18)} opacity="0.54" />
          {/* Right flank pair */}
          <path d={buildPinePath(1288, 164, 74, 22)} opacity="0.58" />
          <path d={buildPinePath(1326, 164, 58, 18)} opacity="0.5" />
        </g>

        {/* 4. Foreground mist-faded rolling hill (overlaps distant pine bases for depth) */}
        <path
          d="M0 156C200 142 410 166 660 156C900 146 1120 138 1360 150C1500 157 1600 152 1680 146V200H0V156Z"
          fill="url(#sanctum-forest-front-hill)"
        />

        {/* 5. Mid/foreground crisper pines (7 trees across bottom-left, center flanks, bottom-right) */}
        <g fill="#1C2E25">
          {/* Bottom-left pair */}
          <path d={buildPinePath(184, 200, 118, 38)} opacity="0.84" />
          <path d={buildPinePath(226, 200, 88, 29)} opacity="0.76" />
          {/* Lower center-left subtle pine */}
          <path d={buildPinePath(596, 200, 76, 25)} opacity="0.76" />
          {/* Lower center-right subtle pine */}
          <path d={buildPinePath(1086, 200, 82, 27)} opacity="0.78" />
          {/* Bottom-right trio */}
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
        {/* Warm glow behind candle */}
        <circle cx="60" cy="36" r="24" fill="#E0A458" opacity="0.14" />
        {/* Bookshelf base */}
        <rect x="20" y="78" width="80" height="8" rx="2" fill="#382F25" />
        {/* Standing books */}
        <rect x="28" y="48" width="12" height="30" rx="2" fill="#4A3027" />
        <rect x="42" y="54" width="10" height="24" rx="2" fill="#3D4631" />
        <rect x="78" y="50" width="12" height="28" rx="2" fill="#63452A" />
        {/* Candle body & flame */}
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

  if (themeId === 'plum') {
    return (
      <svg
        viewBox="0 0 120 100"
        fill="none"
        aria-hidden="true"
        className="h-24 w-28 pointer-events-none"
      >
        {/* Soft crescent moon */}
        <path
          d="M44 48C36 49.5 28.5 44.2 27 36.2C25.8 29.8 29 23.4 34.4 20.5C25.2 20 17.2 27 16.5 36.4C15.8 46.2 23 54.6 32.8 55.3C39 55.8 44.6 53 48 48.5C46.7 48.4 45.3 48.2 44 48Z"
          fill="#F3E8C8"
          opacity="0.9"
        />
        <circle cx="24" cy="18" r="1.8" fill="#F3E8C8" opacity="0.7" />
        <circle cx="94" cy="22" r="2" fill="#F3E8C8" opacity="0.75" />
        <circle cx="88" cy="64" r="1.4" fill="#F3E8C8" opacity="0.6" />
        {/* Feather quill */}
        <path
          d="M84 22C66 22 48 37 45 61L56 61C71 58 84 42 84 22Z"
          fill="#E58FA3"
        />
        <path
          d="M37 78L77 31"
          stroke="#EEE8F4"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M62 47L54 42M69 38L62 34"
          stroke="#16111C"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M30 82C46 78 68 78 90 82"
          stroke="#392E47"
          strokeWidth="2"
          strokeLinecap="round"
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

  if (themeId === 'plum') {
    return (
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="relative flex h-4 w-full items-center"
      >
        <div className="relative h-[4px] w-full rounded-full bg-[#332940]">
          <div
            className="h-full rounded-full bg-[#E58FA3] transition-[width] duration-300"
            style={{ width: `${clamped}%` }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 h-[8px] w-[8px] -translate-y-1/2 rounded-full bg-[#EEE8F4] shadow-[0_0_6px_rgba(238,232,244,0.65)]"
            style={{
              left: clamped === 0 ? '0px' : `${clamped}%`,
              transform: clamped === 0 ? 'translateY(-50%)' : 'translate(-50%, -50%)',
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
