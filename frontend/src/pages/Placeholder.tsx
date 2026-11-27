import { Link, useParams } from 'react-router-dom'
import { Card, EmptyState, PageHeader } from '@/components/ui/display'
export function Placeholder({
  title,
  details = false,
}: {
  title: string
  details?: boolean
}) {
  const { deviceId } = useParams()
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <EmptyState title="Coming Soon">
          <p>
            {details
              ? `Device details for ${deviceId} are in development.`
              : `The ${title} interface is in development.`}
          </p>
          <Link to="/">Back to Overview</Link>
        </EmptyState>
      </Card>
    </>
  )
}
export function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" />
      <Card>
        <EmptyState title="404">
          <p>This address does not exist in the workspace.</p>
          <Link to="/">Back to Overview</Link>
        </EmptyState>
      </Card>
    </>
  )
}
