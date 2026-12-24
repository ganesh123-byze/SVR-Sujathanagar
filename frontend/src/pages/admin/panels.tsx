/* Shared building blocks for the dashboard and analytics, so every admin page looks and behaves alike. */
import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Delta, Sparkline } from './charts'

export function Kpi({ label, value, delta, spark, step, color, foot }: {
  label: string; value: string | number; delta?: number | null; spark: number[]; step?: boolean; color: string; foot: string
}) {
  return (
    <div className="panel kpi-card">
      <div className="kpi-top"><span className="kpi-label">{label}</span>{delta !== undefined && <Delta value={delta} />}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-foot"><span className="small muted nowrap">{foot}</span><Sparkline values={spark} step={step} color={color} /></div>
    </div>
  )
}

export function Panel({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head"><h2>{title}</h2>{right}</div>
      {children}
    </section>
  )
}

/** A count that needs the owner's attention; highlighted when it is above zero. */
export function ActionCard({ label, count, to }: { label: string; count: number; to: string }) {
  return (
    <Link className={`panel action-card ${count > 0 ? 'due' : ''}`} to={to}>
      <b>{count}</b><span>{label}</span>
    </Link>
  )
}

/** Placeholder shaped like the page, shown while numbers load. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton" style={{ height: 32, width: 200, marginBottom: 20 }} />
      <div className="dash-grid kpis">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 112, borderRadius: 16 }} />)}
      </div>
      <div className="skeleton" style={{ height: 380, borderRadius: 16, marginTop: 16 }} />
    </div>
  )
}
