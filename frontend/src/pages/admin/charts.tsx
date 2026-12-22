import { useState } from 'react'
import { PALETTE, niceMax, smoothPath } from './chartUtils'

export interface BarItem {
  key: string
  /** Short axis label. */
  label: string
  value: number
  /** Shown in the tooltip under the title, e.g. "₹4,200 · 3 orders". */
  detail: string
}

/**
 * Interactive column chart. Hover or keyboard-focus a bar for a tooltip; click it (or press Enter)
 * to select it, which the parent can use to show more detail.
 */
export function InteractiveBars({ items, title, selected, onSelect, height }: {
  items: BarItem[]
  title: (i: BarItem) => string
  selected?: string | null
  onSelect?: (key: string | null) => void
  height?: number
}) {
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(1, ...items.map((i) => i.value))
  const n = items.length
  return (
    <div className="ibars">
      <div className="ibars-plot" style={height ? { height } : undefined} role="group" aria-label="Chart">
        {items.map((it, idx) => {
          const pos = ((idx + 0.5) / n) * 100
          const edge = pos < 15 ? 'left' : pos > 85 ? 'right' : 'mid'
          return (
            <button key={it.key} type="button" className={`ibar ${selected === it.key ? 'selected' : ''}`}
              aria-label={`${title(it)}: ${it.detail}`}
              onMouseEnter={() => setActive(idx)} onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(idx)} onBlur={() => setActive(null)}
              onClick={() => onSelect?.(selected === it.key ? null : it.key)}>
              <span style={{ height: `${Math.max((it.value / max) * 100, it.value > 0 ? 3 : 0)}%` }} />
              {active === idx && (
                <div className="ibar-tip" style={edge === 'left' ? { left: 0 } : edge === 'right' ? { right: 0 }
                  : { left: '50%', transform: 'translateX(-50%)' }}>
                  <b>{title(it)}</b>{it.detail}
                </div>
              )}
            </button>
          )
        })}
      </div>
      <div className="chart-axis"><span>{items[0]?.label}</span><span>{items[n - 1]?.label}</span></div>
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="segmented" role="group">
      {options.map((o) => (
        <button key={o.value} type="button" className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ shared helpers */
let gradId = 0

/** Tiny trend line for KPI cards. */
export function Sparkline({ values, color = PALETTE[0], step = false, height = 44 }: {
  values: number[]; color?: string; step?: boolean; height?: number
}) {
  const [id] = useState(() => `sg${++gradId}`)
  const W = 120
  const max = Math.max(1, ...values)
  const n = values.length
  if (n < 2) return null
  const x = (i: number) => (i / (n - 1)) * W
  const y = (v: number) => height - 3 - (v / max) * (height - 8)
  let line: string
  if (step) {
    line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)} L${i < n - 1 ? x(i + 1) : x(i)},${y(v)}`).join(' ')
  } else {
    line = smoothPath(values.map((v, i) => [x(i), y(v)] as [number, number]))
  }
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" aria-hidden style={{ height }}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${W},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

/** "+8.2%" / "-3.1%" pill. */
export function Delta({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="delta flat">new</span>
  const up = value >= 0
  return <span className={`delta ${up ? 'up' : 'down'}`}>{up ? '+' : '−'}{Math.abs(value)}%</span>
}

export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  if (src) return <img className="avatar" src={src} alt="" style={{ width: size, height: size }} loading="lazy" />
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360
  return (
    <span className="avatar" style={{ width: size, height: size, background: `hsl(${hue} 45% 90%)`, color: `hsl(${hue} 45% 28%)`, fontSize: size * 0.36 }}>
      {initials}
    </span>
  )
}

export interface AreaPoint { key: string; label: string; value: number; detail: string }

/**
 * Smooth area chart with gridlines, a hover crosshair and tooltip. Click pins a point; the parent
 * receives it through onSelect. Works with the mouse, touch and the keyboard (arrow keys).
 */
export function AreaChart({ points, format, color = PALETTE[0], height = 260, selected, onSelect, integer }: {
  points: AreaPoint[]
  /** Counts (units, orders): use whole-number gridlines. */
  integer?: boolean
  format: (v: number) => string
  color?: string
  height?: number
  selected?: string | null
  onSelect?: (key: string | null) => void
}) {
  const [id] = useState(() => `ag${++gradId}`)
  const [hover, setHover] = useState<number | null>(null)
  const W = 800
  const H = 260
  const n = points.length
  if (n < 2) return null
  const peak = Math.max(...points.map((p) => p.value))
  const top = integer ? Math.max(4, Math.ceil(peak / 4) * 4) : niceMax(peak)
  const x = (i: number) => (i / (n - 1)) * W
  const y = (v: number) => H - (v / top) * (H - 8) - 1
  const xy = points.map((p, i) => [x(i), y(p.value)] as [number, number])
  const line = smoothPath(xy)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * top)
  const active = hover ?? (selected ? points.findIndex((p) => p.key === selected) : -1)
  const sel = active >= 0 ? points[active] : null
  const labelEvery = Math.ceil(n / 8)

  const move = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setHover(Math.max(0, Math.min(n - 1, Math.round(((clientX - r.left) / r.width) * (n - 1)))))
  }
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); setHover((h) => Math.min(n - 1, (h ?? -1) + 1)) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setHover((h) => Math.max(0, (h ?? n) - 1)) }
    else if (e.key === 'Enter' && hover !== null) onSelect?.(selected === points[hover].key ? null : points[hover].key)
    else if (e.key === 'Escape') setHover(null)
  }
  const pct = sel ? (active / (n - 1)) * 100 : 0

  return (
    <div className="area">
      <div className="area-y" aria-hidden style={{ height }}>
        {[...ticks].reverse().map((t) => <span key={t}>{format(t)}</span>)}
      </div>
      <div className="area-main">
        <div className="area-plot" style={{ height }} tabIndex={0} role="img" aria-label="Interactive chart. Use arrow keys to move between points."
          onMouseMove={(e) => move(e.clientX, e.currentTarget)} onMouseLeave={() => setHover(null)}
          onTouchMove={(e) => move(e.touches[0].clientX, e.currentTarget)} onTouchEnd={() => setHover(null)}
          onFocus={() => hover === null && setHover(n - 1)} onBlur={() => setHover(null)} onKeyDown={key}
          onClick={() => active >= 0 && onSelect?.(selected === points[active].key ? null : points[active].key)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity="0.30" />
                <stop offset="1" stopColor={color} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {ticks.map((t) => <line key={t} x1="0" x2={W} y1={y(t)} y2={y(t)} className="area-grid" vectorEffect="non-scaling-stroke" />)}
            <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${id})`} />
            <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {sel && (
            <>
              <div className="area-cross" style={{ left: `${pct}%` }} />
              <div className="area-dot" style={{ left: `${pct}%`, top: `${(y(sel.value) / H) * 100}%`, borderColor: color }} />
              <div className="area-tip" style={pct < 18 ? { left: `${pct}%` } : pct > 82 ? { left: `${pct}%`, transform: 'translateX(-100%)' }
                : { left: `${pct}%`, transform: 'translateX(-50%)' }}>
                <b>{sel.label}</b>{sel.detail}
              </div>
            </>
          )}
        </div>
        <div className="area-x" aria-hidden>
          {points.map((p, i) => i % labelEvery === 0 ? <span key={p.key} style={{ left: `${(i / (n - 1)) * 100}%` }}>{p.label}</span> : null)}
        </div>
      </div>
    </div>
  )
}

export interface Slice { label: string; value: number; detail?: string }

/** Donut with an interactive legend: hover a slice or a legend row to see its share in the middle. */
export function Donut({ slices, format, centerLabel }: { slices: Slice[]; format: (v: number) => string; centerLabel: string }) {
  const [hot, setHot] = useState<number | null>(null)
  const total = slices.reduce((a, s) => a + s.value, 0)
  const R = 15.9155 // circumference 100
  const offsets = slices.reduce<number[]>((o, sl, i) => [...o, (o[i] ?? 0) + (total > 0 ? (sl.value / total) * 100 : 0)], [0])
  const cur = hot !== null ? slices[hot] : null
  if (total <= 0) return <p className="muted small">No data yet.</p>
  return (
    <div className="donut-wrap">
      <div className="donut">
        <svg viewBox="0 0 42 42" role="img" aria-label={centerLabel}>
          <circle cx="21" cy="21" r={R} fill="none" stroke="var(--bg-muted)" strokeWidth="5" />
          {slices.map((s, i) => {
            const len = (s.value / total) * 100
            return (
              <circle key={s.label} cx="21" cy="21" r={R} fill="none" stroke={PALETTE[i % PALETTE.length]}
                strokeWidth={hot === i ? 6.4 : 5} strokeDasharray={`${Math.max(len - 0.6, 0)} ${100 - Math.max(len - 0.6, 0)}`}
                strokeDashoffset={-offsets[i]} transform="rotate(-90 21 21)" style={{ transition: 'stroke-width .12s', cursor: 'pointer' }}
                opacity={hot === null || hot === i ? 1 : 0.35}
                onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} />
            )
          })}
        </svg>
        <div className="donut-center">
          <b>{cur ? `${Math.round((cur.value / total) * 100)}%` : format(total)}</b>
          <span>{cur ? cur.label : centerLabel}</span>
        </div>
      </div>
      <ul className="donut-legend">
        {slices.map((s, i) => (
          <li key={s.label} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} className={hot === i ? 'hot' : ''}>
            <span className="dot" style={{ background: PALETTE[i % PALETTE.length] }} />
            <span className="lbl">{s.label}</span>
            <span className="val">{s.detail ?? format(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
