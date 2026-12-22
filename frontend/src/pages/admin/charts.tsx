import { useState } from 'react'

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
