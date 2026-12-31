/**
 * Pure inline SVG / CSS decorative motifs for Sanctum's Library view.
 * Zero external images or CDN requests; all decorative motifs are hidden from
 * assistive tech and ignore pointer events.
 */

export function ForestLeafLogo({ className = 'h-9 w-9' }: { className?: string }) {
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

export function HeaderFireflies() {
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

export function ForestHillsBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-0 h-44 overflow-hidden select-none sm:h-56"
    >
      <svg
        viewBox="0 0 1440 260"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
        className="h-full w-full opacity-90"
      >
        {/* Distant hill layer */}
        <path
          d="M0 158C180 116 320 122 500 154C680 186 840 128 1060 118C1230 110 1350 132 1440 150V260H0V158Z"
          fill="#141F1A"
        />

        {/* Minimal geometric distant pine silhouettes */}
        <g fill="#141F1A" opacity="0.95">
          <polygon points="108,140 92,188 124,188" />
          <polygon points="108,124 96,162 120,162" />
          <polygon points="148,148 134,192 162,192" />
          <polygon points="148,134 138,168 158,168" />
          <polygon points="1220,116 1204,166 1236,166" />
          <polygon points="1220,100 1208,140 1232,140" />
          <polygon points="1270,126 1255,172 1285,172" />
          <polygon points="1270,110 1259,148 1281,148" />
        </g>

        {/* Foreground hill layer */}
        <path
          d="M0 198C160 176 340 218 560 202C790 185 960 164 1180 186C1310 199 1385 190 1440 178V260H0V198Z"
          fill="#1A2821"
        />

        {/* Minimal geometric foreground pine silhouettes */}
        <g fill="#1A2821">
          <polygon points="48,168 30,224 66,224" />
          <polygon points="48,148 34,192 62,192" />
          <polygon points="88,184 74,228 102,228" />
          <polygon points="1340,166 1322,224 1358,224" />
          <polygon points="1340,148 1326,192 1354,192" />
          <polygon points="1386,180 1370,226 1402,226" />
        </g>
      </svg>
    </div>
  )
}

export function SaplingIllustration() {
  return (
    <svg
      viewBox="0 0 120 100"
      fill="none"
      aria-hidden="true"
      className="h-24 w-28 pointer-events-none"
    >
      {/* Gentle soil mound */}
      <ellipse cx="60" cy="86" rx="34" ry="8" fill="#1F2D27" />
      <path
        d="M34 86C42 78 78 78 86 86"
        stroke="#283830"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Stem */}
      <path
        d="M60 83C60 66 59 50 60 32"
        stroke="#8BBF8C"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Lower left leaf */}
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
      {/* Right leaf */}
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
      {/* Small bud at top */}
      <circle cx="60" cy="24" r="3.5" fill="#E8D58E" opacity="0.85" />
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

export function VineProgressBar({
  percent,
  label,
}: {
  percent: number
  label: string
}) {
  const clamped = Math.round(Math.min(100, Math.max(0, percent)))

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className="relative flex h-5 w-full items-center"
    >
      {/* Unfilled vine track */}
      <div className="relative h-[3px] w-full rounded-full bg-forest-track">
        {/* Filled growing stem */}
        <div
          className="h-full rounded-full bg-forest-accent transition-[width] duration-300"
          style={{ width: `${clamped}%` }}
        />

        {/* Alternating crisp unstretched SVG leaves along the filled vine */}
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

        {/* Seed bud at 0% or glowing leaf tip on active stem */}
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
