import { Link } from 'react-router-dom'
import { EmptyState, useSeo } from '../../components/ui'

export default function NotFound() {
  useSeo('Page not found')
  return (
    <div className="container">
      <EmptyState title="Page not found" action={<Link to="/" className="btn btn-primary">Go to homepage</Link>}>
        The page you're looking for doesn't exist or has moved.
      </EmptyState>
    </div>
  )
}
