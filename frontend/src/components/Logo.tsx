/**
 * PLACEHOLDER brand mark. Replace with the official SVR Collections logo (SVG preferred)
 * once supplied by the client — keep the same component API so nothing else changes.
 */
export default function Logo({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  const ink = light ? '#ffffff' : 'var(--black)'
  return (
    <span className="logo" aria-label="SVR Collections">
      <svg width={compact ? 30 : 38} height={compact ? 30 : 38} viewBox="0 0 40 40" aria-hidden>
        <circle cx="20" cy="20" r="18.5" fill="none" stroke="var(--gold-500)" strokeWidth="1.5" />
        <g fill="var(--red-700)">
          {[0, 45, 90, 135].map((a) => (
            <ellipse key={a} cx="20" cy="20" rx="3.2" ry="10" transform={`rotate(${a} 20 20)`} opacity="0.92" />
          ))}
        </g>
        <circle cx="20" cy="20" r="2.6" fill="var(--gold-500)" />
      </svg>
      <span className="logo-text">
        <span className="logo-name" style={{ color: ink }}>SVR</span>
        {!compact && <span className="logo-sub" style={{ color: light ? 'var(--gold-300)' : 'var(--gold-600)' }}>Collections</span>}
      </span>
    </span>
  )
}
