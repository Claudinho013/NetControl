import { useState, type ReactNode } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { Activity, Cpu, MemoryStick, Clock, ShieldCheck } from 'lucide-react'
import {
  Card,
  PageHeader,
  StatusBadge,
  EmptyState,
} from '@/components/ui/display'
import { request } from '@/lib/http'
import { usePermissions } from '@/features/auth/permissions'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts'
import './snmp.css'

type Profile = { credential_ref: string; port: number; enabled: boolean }
type Device = {
  id: string
  name: string
  ip_address: string
  profile: Profile | null
}
type Interface = {
  index: string
  name: string
  state: number | null
  speed_mbps: number | null
  in_bps: number | null
  out_bps: number | null
}
type Sample = {
  collected_at: string
  status: string
  metrics: {
    cpu_pct?: number | null
    memory_pct?: number | null
    uptime_ticks?: number
    interfaces?: Interface[]
  }
}
const base = '/api/v1/snmp'
const array = <T,>(v: unknown): T[] => {
  if (!Array.isArray(v)) throw new Error('Invalid response')
  return v as T[]
}
const pct = (v?: number | null) => (v == null ? '—' : `${v.toFixed(1)}%`)
const traffic = (v?: number | null) =>
  v == null ? '—' : `${(v / 1000).toFixed(1)} kb/s`
function Metric({
  label,
  value,
  icon,
  percent,
}: {
  label: string
  value: ReactNode
  icon: ReactNode
  percent?: number | null
}) {
  return (
    <div className="metric snmp-metric">
      <dt>
        {icon}
        {label}
      </dt>
      <dd>{value}</dd>
      {percent != null && (
        <progress aria-label={label} max={100} value={percent} />
      )}
    </div>
  )
}
function uptime(ticks?: number) {
  if (ticks == null) return '—'
  const seconds = Math.floor(ticks / 100)
  return `${Math.floor(seconds / 86400)}d ${Math.floor(seconds / 3600) % 24}h ${Math.floor(seconds / 60) % 60}m ${seconds % 60}s`
}
const axis = { fill: '#a8b8cc', fontSize: 11 }
const tooltip = {
  backgroundColor: '#131e30',
  border: '1px solid #334155',
  color: '#e2e8f0',
}
export function Snmp() {
  const { canDelete } = usePermissions()
  const [selected, setSelected] = useState('')
  const devices = useQuery({
    queryKey: ['snmp'],
    queryFn: ({ signal }) => request(base, { signal, decode: array<Device> }),
    refetchInterval: 15000,
  })
  const device =
    devices.data?.find((d) => d.id === selected) ?? devices.data?.[0]
  const history = useQuery({
    queryKey: ['snmp', device?.id],
    enabled: !!device,
    queryFn: ({ signal }) =>
      request(`${base}/${device?.id}/samples`, {
        signal,
        decode: array<Sample>,
      }),
    refetchInterval: 15000,
  })
  const latest = history.data?.[0]
  const metrics = latest?.metrics
  const points = [...(history.data ?? [])].reverse().map((s) => ({
    time: new Date(s.collected_at).toLocaleTimeString(),
    cpu: s.metrics.cpu_pct ?? null,
    memory: s.metrics.memory_pct ?? null,
  }))
  const trafficPoints = [...(history.data ?? [])].reverse().map((s) => {
    const interfaces = s.metrics.interfaces ?? []
    const sum = (key: 'in_bps' | 'out_bps') =>
      interfaces.length && interfaces.every((i) => i[key] != null)
        ? interfaces.reduce((total, i) => total + (i[key] ?? 0), 0) / 1000
        : null
    return {
      time: new Date(s.collected_at).toLocaleTimeString(),
      rx: sum('in_bps'),
      tx: sum('out_bps'),
    }
  })
  return (
    <div className="snmp-page">
      <PageHeader
        title="Monitoring"
        description="SNMP telemetry · Read-only infrastructure insights"
      />
      <Card className="snmp-hero">
        <ShieldCheck size={32} />
        <div>
          <h2>Infrastructure telemetry</h2>
          <p>SNMPv3 · Authenticated and encrypted collection</p>
        </div>
      </Card>
      {devices.isError && (
        <p role="alert">
          Unable to load devices.{' '}
          <button onClick={() => void devices.refetch()}>Retry</button>
        </p>
      )}
      {devices.isPending && <p role="status">Loading devices…</p>}
      {devices.data?.length === 0 && (
        <Card>No devices registered. Add a device in Inventory first.</Card>
      )}
      {device && (
        <>
          <Card className="snmp-select">
            <label>
              Device{' '}
              <select
                value={device.id}
                onChange={(e) => setSelected(e.target.value)}
              >
                {devices.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · {d.ip_address}
                  </option>
                ))}
              </select>
            </label>
            <span>
              {device.profile?.enabled
                ? 'Collection enabled'
                : 'Collection disabled'}
            </span>
            {canDelete && (
              <ProfileForm
                key={device.id}
                device={device}
                refresh={() => void devices.refetch()}
              />
            )}
          </Card>
          {history.isError && <p role="alert">Unable to load telemetry.</p>}
          {history.isPending && <p role="status">Loading telemetry…</p>}
          <dl className="snmp-metrics">
            <Metric
              label="CPU"
              value={pct(metrics?.cpu_pct)}
              percent={metrics?.cpu_pct}
              icon={<Cpu size={17} />}
            />
            <Metric
              label="Memory"
              value={pct(metrics?.memory_pct)}
              percent={metrics?.memory_pct}
              icon={<MemoryStick size={17} />}
            />
            <Metric
              label="Agent uptime"
              value={uptime(metrics?.uptime_ticks)}
              icon={<Clock size={17} />}
            />
            <Metric
              label="SNMP status"
              value={
                <StatusBadge
                  status={
                    latest?.status === 'ok'
                      ? 'online'
                      : latest
                        ? 'offline'
                        : 'unknown'
                  }
                >
                  {latest?.status === 'ok'
                    ? 'Available'
                    : latest
                      ? 'Unavailable'
                      : 'No samples'}
                </StatusBadge>
              }
              icon={<Activity size={17} />}
            />
          </dl>
          <Card className="snmp-chart">
            <h2>Resource utilization</h2>
            <p>
              {latest
                ? `Last sample: ${new Date(latest.collected_at).toLocaleString()}`
                : 'Waiting for the first collection.'}
            </p>
            {points.some((p) => p.cpu != null || p.memory != null) ? (
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={points}>
                  <CartesianGrid
                    stroke="#253247"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis dataKey="time" minTickGap={30} tick={axis} />
                  <YAxis domain={[0, 100]} unit="%" tick={axis} width={48} />
                  <Tooltip
                    contentStyle={tooltip}
                    labelStyle={{ color: '#e2e8f0' }}
                  />
                  <Legend />
                  <Line
                    dataKey="cpu"
                    name="CPU"
                    stroke="#38BDF8"
                    connectNulls={false}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Line
                    dataKey="memory"
                    name="Memory"
                    stroke="#4ADE80"
                    connectNulls={false}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState title="No resource samples yet">
                Waiting for available CPU or memory metrics.
              </EmptyState>
            )}
          </Card>
          <Card>
            <h2>Aggregate interface traffic</h2>
            <p>Sum of reported interfaces; may count traffic more than once.</p>
            {trafficPoints.some((p) => p.rx != null || p.tx != null) ? (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={trafficPoints}>
                  <CartesianGrid
                    stroke="#253247"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis dataKey="time" minTickGap={30} tick={axis} />
                  <YAxis unit=" kb/s" tick={axis} width={72} />
                  <Tooltip
                    contentStyle={tooltip}
                    labelStyle={{ color: '#e2e8f0' }}
                  />
                  <Legend />
                  <Line
                    dataKey="rx"
                    stroke="#38BDF8"
                    connectNulls={false}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Line
                    dataKey="tx"
                    stroke="#4ADE80"
                    connectNulls={false}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState title="No traffic samples yet">
                Waiting for consecutive valid counter samples.
              </EmptyState>
            )}
          </Card>
          <Card>
            <h2>Network interfaces</h2>
            <p>Rates require consecutive valid counter samples.</p>
            <div className="snmp-interfaces">
              {metrics?.interfaces?.length ? (
                metrics.interfaces.map((i) => (
                  <article key={i.index}>
                    <strong>{i.name}</strong>
                    <span>
                      <StatusBadge
                        status={
                          i.state === 1
                            ? 'online'
                            : i.state === 2
                              ? 'offline'
                              : 'unknown'
                        }
                      >
                        {i.state === 1
                          ? 'Up'
                          : i.state === 2
                            ? 'Down'
                            : 'Unknown'}
                      </StatusBadge>{' '}
                      · {i.speed_mbps ?? '—'} Mbps
                    </span>
                    <span>
                      RX {traffic(i.in_bps)} · TX {traffic(i.out_bps)}
                    </span>
                  </article>
                ))
              ) : (
                <p>No interface data available.</p>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  )
}
function ProfileForm({
  device,
  refresh,
}: {
  device: Device
  refresh: () => void
}) {
  const [ref, setRef] = useState(device.profile?.credential_ref ?? '')
  const [port, setPort] = useState(device.profile?.port ?? 161)
  const [enabled, setEnabled] = useState(device.profile?.enabled ?? false)
  const save = useMutation({
    mutationFn: () =>
      request(`${base}/${device.id}/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential_ref: ref, port, enabled }),
        decode: (v) => v,
      }),
    onSuccess: refresh,
  })
  return (
    <form
      className="snmp-form"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <label>
        Credential reference
        <input
          required
          pattern="[A-Za-z0-9_-]{1,64}"
          value={ref}
          onChange={(e) => setRef(e.target.value)}
        />
      </label>
      <label>
        UDP port
        <input
          type="number"
          min={1}
          max={65535}
          required
          value={port}
          onChange={(e) => setPort(Number(e.target.value))}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />{' '}
        Enable collection
      </label>
      <button disabled={save.isPending} type="submit">
        Save profile
      </button>
      {save.isError && <span role="alert">Profile could not be saved.</span>}
      {save.isSuccess && <span role="status">Profile saved.</span>}
    </form>
  )
}
