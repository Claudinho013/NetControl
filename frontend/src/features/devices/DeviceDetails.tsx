import { usePermissions } from '@/features/auth/permissions'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, Clock, RefreshCw, Server, Wifi } from 'lucide-react'
import { Button } from '@/components/ui/controls'
import {
  Card,
  PageHeader,
  StatusBadge,
  MetricCard,
  ErrorState,
  LoadingState,
  EmptyState,
} from '@/components/ui/display'
import { Table, Pagination } from '@/components/ui/table'
import { fetchDevice, fetchChecks, checkDevice } from '@/services/devices'
import { fetchDeviceStatistics, fetchTimeseries } from '@/services/statistics'
import { TrendChart } from '@/features/dashboard/TrendChart'
import { periods, type Period } from '@/types/statistics'
import { ApiError } from '@/lib/http'
import '@/features/dashboard/dashboard.css'
import './devices.css'

const time = (v: string | null) => (v ? new Date(v).toLocaleString() : 'Never')
const metric = (v: number | null | undefined, unit: string) =>
  v == null ? '—' : `${v.toFixed(3)} ${unit}`
export function DeviceDetails() {
  const { deviceId } = useParams()
  return deviceId ? (
    <Details key={deviceId} id={deviceId} />
  ) : (
    <ErrorState>Missing device ID.</ErrorState>
  )
}
function Details({ id }: { id: string }) {
  const { canOperate } = usePermissions()
  const [period, setPeriod] = useState<Period>('24h')
  const [page, setPage] = useState(1)
  const client = useQueryClient()
  const device = useQuery({
    queryKey: ['devices', 'detail', id],
    queryFn: ({ signal }) => fetchDevice(id, signal),
    refetchInterval: 15000,
  })
  const missing =
    device.error instanceof ApiError && device.error.status === 404
  const enabled = !!device.data && !missing
  const stats = useQuery({
    queryKey: ['statistics', 'device', id, period],
    queryFn: ({ signal }) => fetchDeviceStatistics(id, period, signal),
    enabled,
    refetchInterval: 30000,
  })
  const series = useQuery({
    queryKey: ['statistics', 'device-series', id, period],
    queryFn: ({ signal }) => fetchTimeseries(period, signal, id),
    enabled,
    refetchInterval: 30000,
  })
  const history = useQuery({
    queryKey: ['devices', 'checks', id, page],
    queryFn: ({ signal }) => fetchChecks(id, page, signal),
    enabled,
    refetchInterval: 15000,
  })
  const ping = useMutation({
    mutationFn: () => checkDevice(id),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['devices'] }),
        client.invalidateQueries({ queryKey: ['statistics'] }),
      ])
    },
  })
  const refresh = () => {
    void device.refetch()
    if (enabled) {
      void stats.refetch()
      void series.refetch()
      void history.refetch()
    }
  }
  const busy = [device, stats, series, history].some((q) => q.isFetching)
  const stale = [device, stats, series, history].some(
    (q) => q.isError || q.fetchStatus === 'paused',
  )
  const d = device.data
  const m = stats.data
  const pages = Math.max(1, Math.ceil((history.data?.total ?? 0) / 20))
  return (
    <div className="devices-page dashboard device-details">
      <Link className="device-detail-link" to="/devices">
        ← Back to devices
      </Link>
      <PageHeader
        title={d?.name ?? 'Device details'}
        description={d ? `${d.ip_address} · ${d.device_type}` : undefined}
        action={
          <div className="device-actions">
            {d && (
              <Link className="button" to={'/topology?device=' + d.id}>
                View on map
              </Link>
            )}
            <Button onClick={refresh} disabled={busy}>
              <RefreshCw size={16} /> {busy ? 'Refreshing…' : 'Refresh'}
            </Button>
            {canOperate && (
              <Button
                disabled={
                  !d?.monitoring_enabled || stale || missing || ping.isPending
                }
                onClick={() => ping.mutate()}
              >
                <Activity size={16} />{' '}
                {ping.isPending ? 'Checking…' : 'Run check'}
              </Button>
            )}
          </div>
        }
      />
      {missing ? (
        <ErrorState>Device not found. It may have been deleted.</ErrorState>
      ) : !d ? (
        stale ? (
          <ErrorState>Device unavailable. Try refreshing.</ErrorState>
        ) : (
          <LoadingState>Loading device…</LoadingState>
        )
      ) : (
        <>
          {stale && (
            <ErrorState>
              Some data is unavailable or stale. Previously loaded values may be
              outdated.
            </ErrorState>
          )}
          {ping.isError && <ErrorState>{ping.error.message}</ErrorState>}
          {ping.isSuccess && <p role="status">Check completed: {ping.data}.</p>}
          <Card className="device-editor">
            <h2>Device information</h2>
            <StatusBadge status={d.status} />
            <dl className="detail-fields">
              {Object.entries({
                'IP address': d.ip_address,
                Hostname: d.hostname,
                'MAC address': d.mac_address,
                Manufacturer: d.manufacturer,
                Model: d.model,
                Location: d.location,
                Description: d.description,
                Monitoring: d.monitoring_enabled ? 'Enabled' : 'Disabled',
                'Last seen': time(d.last_seen_at),
                Created: time(d.created_at),
                Updated: time(d.updated_at),
              }).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value ?? '—'}</dd>
                </div>
              ))}
            </dl>
            <p className="device-note">
              Status reflects the last recorded check, not a live guarantee.
            </p>
          </Card>
          <div className="switcher" role="group" aria-label="Statistics period">
            {periods.map((p) => (
              <button
                key={p}
                aria-pressed={p === period}
                onClick={() => setPeriod(p)}
              >
                {p}
              </button>
            ))}
          </div>
          <dl className="summary detail-metrics">
            <MetricCard
              label="Observed availability"
              value={metric(m?.availability_pct, '%')}
              icon={<Wifi size={16} />}
            />
            <MetricCard
              label="Average latency"
              value={metric(m?.latency_avg_ms, 'ms')}
              icon={<Activity size={16} />}
            />
            <MetricCard
              label="Packet loss"
              value={metric(m?.packet_loss_pct, '%')}
              icon={<Server size={16} />}
            />
            <MetricCard
              label="Total checks"
              value={m?.checks ?? '—'}
              icon={<Clock size={16} />}
            />
          </dl>
          <p className="device-note">
            Availability is based on observed checks, excluding unknown results;
            it is not an uptime SLA.
          </p>
          <TrendChart
            series={series.data}
            failed={series.isError || series.fetchStatus === 'paused'}
          />
          <Card className="device-list">
            <h2>Check history</h2>
            <p className="device-note">
              All recorded checks, independent of the statistics period. New
              checks may shift page contents.
            </p>
            {history.data ? (
              history.data.items.length ? (
                <div className="device-table-scroll">
                  <Table label="Check history">
                    <thead>
                      <tr>
                        {[
                          'Time',
                          'Status',
                          'Latency',
                          'Loss',
                          'Packets received / sent',
                          'Error',
                        ].map((h) => (
                          <th key={h} scope="col">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {history.data.items.map((c) => (
                        <tr key={c.id}>
                          <td>{time(c.checked_at)}</td>
                          <td>
                            <StatusBadge status={c.status} />
                          </td>
                          <td>
                            {c.latency_avg_ms === null
                              ? '—'
                              : `${c.latency_avg_ms} ms`}
                          </td>
                          <td>
                            {c.packet_loss === null ? '—' : `${c.packet_loss}%`}
                          </td>
                          <td>
                            {c.packets_received ?? '—'} /{' '}
                            {c.packets_sent ?? '—'}
                          </td>
                          <td>{c.error_message ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              ) : (
                <EmptyState title="No checks on this page" />
              )
            ) : history.isError || history.fetchStatus === 'paused' ? (
              <ErrorState>History unavailable.</ErrorState>
            ) : (
              <LoadingState>Loading checks…</LoadingState>
            )}
            {history.data && (
              <Pagination page={page} pages={pages} onChange={setPage} />
            )}
          </Card>
        </>
      )}
    </div>
  )
}
