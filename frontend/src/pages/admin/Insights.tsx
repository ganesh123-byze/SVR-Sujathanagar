import { Link } from 'react-router-dom'
import type { Insight } from '../../api/types'

export function Insights({ items }: { items: Insight[] }) {
  if (!items.length) return null
  return (
    <section className="panel insight-card">
      <div className="panel-head"><h2>Insights for you</h2></div>
      {items.map((i, k) => (
        <div className="insight" key={k}>
          <span className={`insight-dot ${i.tone}`} />
          <Link style={{ color: 'inherit', textDecoration: 'none' }} to={i.link}>{i.text}</Link>
        </div>
      ))}
    </section>
  )
}
