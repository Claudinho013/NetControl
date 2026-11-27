import { lazy, memo, Suspense, useState } from 'react'
import { Activity } from 'lucide-react'
import { Card, EmptyState, Skeleton } from '@/components/ui/display'
import type { Timeseries } from '@/types/statistics'

const metrics = [
  {
    key: 'latency_avg_ms',
    label: 'Latency',
    name: 'Average latency',
    unit: 'ms',
    color: '#38bdf8',
  },
  {
    key: 'availability_pct',
    label: 'Availability',
    name: 'Observed Availability',
    unit: '%',
    color: '#4ade80',
  },
  {
    key: 'packet_loss_pct',
    label: 'Packet loss',
    name: 'Packet loss',
    unit: '%',
    color: '#fbbf24',
  },
] as const
const TrendPlot = lazy(() => import('./TrendPlot'))
export const TrendChart = memo(function TrendChart({
  series,
  failed,
}: {
  series?: Timeseries
  failed: boolean
}) {
  const [selected, setSelected] = useState(0)
  const { key, label, name, unit, color } = metrics[selected]
  const hasValue = series?.points.some((p) => p[key] !== null)
  return (
    <Card className="trend">
      <div className="chart-heading">
        <span className="heading-icon">
          <Activity size={17} />
        </span>
        <h2>Performance history</h2>
      </div>
      <div className="chart-tools">
        <div className="switcher" role="group" aria-label="Historical metric">
          {metrics.map((m, i) => (
            <button
              key={m.key}
              aria-pressed={selected === i}
              onClick={() => setSelected(i)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      {series ? (
        hasValue ? (
          <Suspense fallback={<Skeleton label="Loading chart" />}>
            <TrendPlot
              series={series}
              metricKey={key}
              name={name}
              unit={unit}
              color={color}
            />
          </Suspense>
        ) : (
          <EmptyState title="No data">
            <p>No {label.toLowerCase()} samples in this period.</p>
          </EmptyState>
        )
      ) : failed ? (
        <p className="no-result">History unavailable</p>
      ) : (
        <Skeleton label="Loading history" />
      )}
      <div className="chart-foot">
        <span>
          <i style={{ background: color }} />
          {name}
        </span>
        <code>{series?.interval ?? '—'} buckets · UTC</code>
      </div>
    </Card>
  )
})
