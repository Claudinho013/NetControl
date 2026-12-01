import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Radar,
  ShieldCheck,
  Activity,
  Server,
  Plus,
  ListChecks,
  CircleCheck,
  CircleHelp,
  MinusCircle,
} from 'lucide-react'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/display'
import { ApiError, request } from '@/lib/http'
import { usePermissions } from '@/features/auth/permissions'
import './discovery.css'

type Scan = {
  id: number
  network: string
  status: string
  total: number
  completed: number
  created_at: string
  results: {
    ip: string
    status: string
    mac?: string | null
    hostname?: string | null
    registered?: boolean
  }[]
}
const path = '/api/v1/discovery'
const post = (url: string, data: object) =>
  request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    decode: (v) => v,
  })

export function Discovery() {
  const [network, setNetwork] = useState('127.0.0.1/32')
  const [selected, setSelected] = useState<number | null>(null)
  const [filter, setFilter] = useState('all')
  const { canOperate } = usePermissions()
  const client = useQueryClient()
  const history = useQuery({
    queryKey: ['discovery'],
    queryFn: ({ signal }) =>
      request(path, {
        signal,
        decode: (v) => {
          if (!Array.isArray(v)) throw new Error('Invalid history')
          return v as Scan[]
        },
      }),
    refetchInterval: 2000,
  })
  const scans = history.data ?? []
  const scan = scans.find((s) => s.id === selected) ?? scans[0]
  const running = scans.some((s) => s.status === 'running')
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['discovery'] })
  }
  const start = useMutation({
    mutationFn: () => post(path, { network }),
    onSuccess: () => {
      setSelected(null)
      setFilter('all')
      add.reset()
      cancel.reset()
      refresh()
    },
  })
  const add = useMutation({
    mutationFn: (addresses: string[]) =>
      post(`${path}/${scan?.id}/import`, { addresses }),
    onSuccess: () => {
      void client.invalidateQueries()
    },
  })
  const cancel = useMutation({
    mutationFn: () => post(`${path}/${scan?.id}/cancel`, {}),
    onSuccess: refresh,
  })
  const available =
    scan?.results.filter((r) => r.status === 'responded' && !r.registered) ?? []
  const found =
    scan?.results.filter((r) => r.status === 'responded').length ?? 0
  const progress = scan?.total
    ? Math.round((100 * scan.completed) / scan.total)
    : 0
  const rows = (scan?.results ?? []).filter(
    (r) =>
      filter === 'all' ||
      (filter === 'registered'
        ? r.registered
        : r.status === 'responded' && !r.registered),
  )
  return (
    <section className="discovery-page">
      <header className="discovery-hero">
        <div>
          <span className="discovery-kicker">
            <Radar size={17} /> NETWORK INTELLIGENCE
          </span>
          <h1>Network Discovery</h1>
          <p>
            Explore authorized networks and bring responding hosts into your
            inventory.
          </p>
        </div>
        <div className="discovery-radar" aria-hidden="true">
          <Radar size={84} strokeWidth={1} />
        </div>
      </header>
      <div className="discovery-metrics">
        <article>
          <Activity />
          <span>Hosts checked</span>
          <strong>{scan?.completed ?? 0}</strong>
        </article>
        <article>
          <Server />
          <span>Responding hosts</span>
          <strong>{found}</strong>
        </article>
        <article>
          <ListChecks />
          <span>In inventory</span>
          <strong>
            {scan?.results.filter((r) => r.registered).length ?? 0}
          </strong>
        </article>
        <article>
          <Plus />
          <span>New hosts</span>
          <strong>{available.length}</strong>
        </article>
      </div>
      <div className="discovery-panel">
        <h2>
          <ShieldCheck size={20} /> Authorized scan
        </h2>
        <p>IPv4 only · Up to 64 addresses · ICMP discovery</p>
        {canOperate ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              start.mutate()
            }}
          >
            <label htmlFor="discovery-network">Network CIDR</label>
            <div className="discovery-form">
              <input
                id="discovery-network"
                value={network}
                onChange={(e) => setNetwork(e.target.value)}
                required
                maxLength={43}
              />
              <button
                disabled={
                  running ||
                  start.isPending ||
                  history.isPending ||
                  history.isError
                }
                type="submit"
              >
                <Radar size={18} />{' '}
                {start.isPending
                  ? 'Starting…'
                  : running
                    ? 'Scan running'
                    : 'Start discovery'}
              </button>
            </div>
          </form>
        ) : (
          <p>Read-only access</p>
        )}
        {start.isError && (
          <ErrorState>
            {start.error instanceof ApiError && start.error.status === 422
              ? 'Enter an authorized IPv4 network in CIDR notation, with up to 64 addresses.'
              : start.error.message}
          </ErrorState>
        )}
        {history.isError && <p role="alert">Unable to load scan history.</p>}
      </div>
      <div className="discovery-columns">
        <aside className="discovery-panel">
          <h2>
            Scan history <small>{scans.length}</small>
          </h2>
          {history.isPending && (
            <div className="discovery-skeleton" role="status">
              Loading scan history…
              <Skeleton label="Loading scans" />
            </div>
          )}
          {!scans.length && history.isSuccess && <p>No scans recorded.</p>}
          {scans.map((s) => (
            <button
              key={s.id}
              className="discovery-history"
              aria-pressed={scan?.id === s.id}
              onClick={() => {
                setSelected(s.id)
                setFilter('all')
                cancel.reset()
                add.reset()
              }}
            >
              <strong>{s.network}</strong>
              <span>
                {s.status} · {new Date(s.created_at).toLocaleString()}
              </span>
            </button>
          ))}
        </aside>
        <article className="discovery-panel">
          <h2>Scan results</h2>
          {scan ? (
            <>
              <div className="discovery-progress-label" role="status">
                <span>
                  {scan.status} · {scan.completed}/{scan.total}
                </span>
                <strong>{progress}%</strong>
              </div>
              <progress aria-label="Scan progress" value={progress} max={100} />
              <div className="discovery-actions">
                {canOperate && scan.status === 'running' && (
                  <button
                    disabled={cancel.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Cancel this scan? Completed observations will be kept.',
                        )
                      )
                        cancel.mutate()
                    }}
                  >
                    Cancel scan
                  </button>
                )}
                {canOperate && available.length > 0 && (
                  <button
                    disabled={add.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Import ' +
                            available.length +
                            ' new hosts with monitoring disabled?',
                        )
                      )
                        add.mutate(available.map((r) => r.ip))
                    }}
                  >
                    Import all new ({available.length})
                  </button>
                )}
              </div>
              {cancel.isError && <p role="alert">{cancel.error.message}</p>}
              {scan.results.length > 0 && (
                <label className="discovery-filter">
                  Show hosts
                  <select
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="all">All observations</option>
                    <option value="new">New hosts</option>
                    <option value="registered">In inventory</option>
                  </select>
                </label>
              )}
              <div
                className="discovery-table"
                role="region"
                aria-label="Discovered hosts"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th>IP address</th>
                      <th>Observation</th>
                      <th>Hostname</th>
                      <th>MAC</th>
                      <th>Inventory</th>
                      {canOperate && <th>Action</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.ip}>
                        <td data-label="IP address">{r.ip}</td>
                        <td data-label="Observation">
                          <span className={`discovery-status ${r.status}`}>
                            {r.status === 'responded' ? (
                              <CircleCheck size={13} />
                            ) : r.status === 'no_reply' ? (
                              <MinusCircle size={13} />
                            ) : (
                              <CircleHelp size={13} />
                            )}{' '}
                            {r.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td data-label="Hostname">{r.hostname ?? '—'}</td>
                        <td data-label="MAC">{r.mac ?? '—'}</td>
                        <td data-label="Inventory">
                          {r.registered
                            ? 'Registered'
                            : r.status === 'responded'
                              ? 'New'
                              : '—'}
                        </td>
                        {canOperate && (
                          <td>
                            {r.status === 'responded' && !r.registered && (
                              <button
                                disabled={add.isPending}
                                onClick={() => add.mutate([r.ip])}
                              >
                                <Plus size={15} /> Import
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!rows.length && (
                <p>
                  {scan.status === 'running' && !scan.completed
                    ? 'Waiting for the first observation…'
                    : 'No matching observations.'}
                </p>
              )}
              {add.isSuccess && (
                <p role="status">
                  Import completed. New devices have monitoring disabled.
                </p>
              )}
              {add.isError && <p role="alert">{add.error.message}</p>}
              <p>No reply does not prove a device is offline.</p>
            </>
          ) : history.isPending ? (
            <Skeleton label="Loading observations…" />
          ) : (
            history.isSuccess && (
              <EmptyState title="No observations yet">
                <p>
                  {canOperate
                    ? 'Start an authorized scan to see observations here.'
                    : 'Observations will appear after an authorized scan.'}
                </p>
              </EmptyState>
            )
          )}
        </article>
      </div>
    </section>
  )
}
