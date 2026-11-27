import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  Clock3,
  Hourglass,
  RefreshCw,
  Signal,
  Waves,
} from 'lucide-react'
import { Button } from '@/components/ui/controls'
import {
  ErrorState,
  MetricCard,
  PageHeader,
  Skeleton,
} from '@/components/ui/display'
import {
  fetchDeviceTypes,
  fetchOverview,
  fetchTimeseries,
} from '@/services/statistics'
import { periods, type Period } from '@/types/statistics'
import { TrendChart } from './TrendChart'
import { Coverage, StatusPanel, TypesPanel } from './InventoryPanels'
import { ModuleDirectory } from './ModuleDirectory'
import './dashboard.css'

const poll = {
  refetchInterval: 30_000,
  staleTime: 30_000,
  refetchIntervalInBackground: false,
}
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 })
function metric(n: number | null, unit: string) {
  return n === null ? 'No data' : number.format(n) + unit
}
export function Dashboard() {
  const [period, setPeriod] = useState<Period>('24h')
  const overview = useQuery({
    ...poll,
    queryKey: ['statistics', 'overview', period],
    queryFn: ({ signal }) => fetchOverview(period, signal),
  })
  const series = useQuery({
    ...poll,
    queryKey: ['statistics', 'timeseries', period],
    queryFn: ({ signal }) => fetchTimeseries(period, signal),
  })
  const types = useQuery({
    ...poll,
    queryKey: ['statistics', 'device-types'],
    queryFn: ({ signal }) => fetchDeviceTypes(signal),
  })
  const queries = [overview, series, types]
  const busy = queries.some((q) => q.isFetching)
  const failed = queries.filter((q) => q.isError || q.isPaused)
  const stale = failed.some((q) => q.data !== undefined)
  const refresh = () => {
    for (const q of queries) void q.refetch({ cancelRefetch: false })
  }
  const history = overview.data?.history
  const inventory = overview.data?.inventory
  const updated = Math.min(...queries.map((q) => q.dataUpdatedAt))
  return (
    <div className="dashboard">
      <PageHeader
        title="Network overview"
        description="Network inventory and observed monitoring performance."
        action={
          <div className="dash-actions">
            <div
              className="switcher periods"
              role="group"
              aria-label="Analysis period"
            >
              {periods.map((p) => (
                <button
                  key={p}
                  aria-pressed={period === p}
                  onClick={() => setPeriod(p)}
                >
                  {p}
                </button>
              ))}
            </div>
            <Button
              className="refresh"
              disabled={busy || queries.some((q) => q.isPaused)}
              onClick={refresh}
            >
              <RefreshCw size={15} />
              Refresh
            </Button>
          </div>
        }
      />
      {!!failed.length && (
        <div className="dash-warning">
          <ErrorState>
            {stale
              ? 'Stale data · Refresh failed. Last successful results are shown where available.'
              : 'Statistics unavailable. Check the API and database connection.'}
          </ErrorState>
        </div>
      )}
      <div className="section-label">
        <h2>Period summary</h2>
        <span>
          <Clock3 size={13} />
          {updated
            ? `Last updated ${new Date(updated).toLocaleTimeString('en-GB')}`
            : 'Awaiting update'}
        </span>
      </div>
      <dl className="summary-grid">
        {[
          {
            label: 'Observed Availability',
            value: history && metric(history.availability_pct, '%'),
            icon: <Signal />,
            tone: 'green',
          },
          {
            label: 'Average latency',
            value: history && metric(history.latency_avg_ms, ' ms'),
            icon: <Activity />,
            tone: 'blue',
          },
          {
            label: 'Packet loss',
            value: history && metric(history.packet_loss_pct, '%'),
            icon: <Waves />,
            tone: 'amber',
          },
          {
            label: 'Total checks',
            value: history && number.format(history.checks),
            icon: <Hourglass />,
            tone: 'violet',
          },
        ].map((m) => (
          <div key={m.label} className={'panel summary ' + m.tone}>
            <MetricCard
              label={m.label}
              icon={m.icon}
              value={
                m.value ??
                (overview.isError || overview.isPaused ? (
                  'Unavailable'
                ) : (
                  <Skeleton label={'Loading ' + m.label} />
                ))
              }
            />
          </div>
        ))}
      </dl>
      <div className="dash-charts">
        <TrendChart
          series={series.data}
          failed={series.isError || series.isPaused}
        />
        <StatusPanel
          inventory={inventory}
          failed={overview.isError || overview.isPaused}
        />
      </div>
      <div className="section-label">
        <h2>Current inventory</h2>
        <span>Independent of selected period</span>
      </div>
      <div className="inventory-grid">
        <TypesPanel
          items={types.data}
          failed={types.isError || types.isPaused}
        />
        <Coverage
          inventory={inventory}
          failed={overview.isError || overview.isPaused}
        />
      </div>
      <p className="metric-note">
        Availability reflects observed ICMP samples. An offline result means no
        echo reply was received.
      </p>
      <details className="directory-fold">
        <summary>Module directory</summary>
        <ModuleDirectory />
      </details>
    </div>
  )
}
