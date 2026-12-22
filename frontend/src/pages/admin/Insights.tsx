import { Link } from 'react-router-dom'
import type { Insight } from '../../api/types'

export function Insights({ items }: { items: Insight[] }) {
  if (!items.length) return null
  return (
    <div className="card" style={{ marginBottom: 'var(--s-4)' }}>
      <h2>Insights for you</h2>
      {items.map((i, k) => (
        <div className="insight" key={k}>
          <span className={`insight-dot ${i.tone}`} />
          <Link style={{ color: 'inherit', textDecoration: 'none' }} to={i.link}>{i.text}</Link>
        </div>
      ))}
    </div>
  )
}
