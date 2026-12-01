import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Network, Layers, ShieldAlert } from 'lucide-react'
import {
  Card,
  PageHeader,
  MetricCard,
  EmptyState,
  ErrorState,
} from '@/components/ui/display'
import { usePermissions } from '@/features/auth/permissions'
import { request } from '@/lib/http'
import { Link } from 'react-router-dom'
import './ipam.css'

type Subnet = {
  id: string
  name: string
  cidr: string
  vlan: number | null
  capacity: string
  first: string
  last: string
  version: number
}
type Entry = {
  address: string
  devices: { id: string; name: string }[]
  reservation: { id: string; label: string } | null
}
type Detail = Subnet & {
  occupied: number
  conflicts: number
  reserved: number
  entries: Entry[]
}
const api = '/api/v1/ipam'
function call<T>(path: string, method = 'GET', body?: unknown) {
  return request<T>(api + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    decode: (value) => value as T,
  })
}
export function Ipam() {
  const { canOperate, canDelete } = usePermissions()
  const client = useQueryClient()
  const [selected, select] = useState('')
  const [offset, setOffset] = useState('0')
  const [cidr, setCidr] = useState('')
  const [name, setName] = useState('')
  const [vlan, setVlan] = useState('')
  const [address, setAddress] = useState('')
  const [label, setLabel] = useState('')
  const [editing, setEditing] = useState(false)
  const [calculation, setCalculation] = useState<Subnet | null>(null)
  const list = useQuery({
    queryKey: ['ipam'],
    queryFn: () => call<Subnet[]>('/subnets'),
  })
  const detail = useQuery({
    queryKey: ['ipam', selected, offset],
    enabled: !!selected,
    queryFn: () => call<Detail>(`/subnets/${selected}?offset=${offset}`),
  })
  const action = useMutation({
    mutationFn: (args: { path: string; method: string; body?: unknown }) =>
      call<unknown>(args.path, args.method, args.body),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['ipam'] })
    },
  })
  const calculator = useMutation({
    mutationFn: () =>
      call<Subnet>(`/calculate?cidr=${encodeURIComponent(cidr)}`),
    onSuccess: setCalculation,
  })
  const data = detail.data
  return (
    <div className="ipam-page">
      <PageHeader
        title="IP Address Management"
        description="Plan address space, manage reservations and reconcile your network inventory."
      />
      <div className="ipam-metrics">
        <MetricCard
          label="Managed subnets"
          value={list.data?.length ?? '—'}
          icon={<Network />}
        />
        <MetricCard
          label="VLAN IDs in use"
          value={
            list.data
              ? new Set(
                  list.data.flatMap((s) => (s.vlan === null ? [] : [s.vlan])),
                ).size
              : '—'
          }
          icon={<Layers />}
        />
        <MetricCard
          label="Selected subnet conflicts"
          value={data?.conflicts ?? '—'}
          icon={<ShieldAlert />}
        />
      </div>
      <Card className="ipam-form">
        <h2>{editing ? 'Edit subnet' : 'CIDR calculator'}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            calculator.mutate()
          }}
        >
          <label>
            CIDR
            <input
              value={cidr}
              onChange={(e) => {
                setCidr(e.target.value)
                setCalculation(null)
              }}
              placeholder="192.168.10.0/24"
              required
              readOnly={editing}
            />
          </label>
          <button type="submit" disabled={calculator.isPending}>
            Calculate
          </button>
        </form>
        {calculator.isError && (
          <ErrorState>Invalid or unavailable CIDR calculation.</ErrorState>
        )}
        {calculation && (
          <p>
            IPv{calculation.version} · {calculation.capacity} usable addresses ·{' '}
            {calculation.first} – {calculation.last}
          </p>
        )}
        {canOperate && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              action.mutate(
                {
                  path: editing ? `/subnets/${selected}` : '/subnets',
                  method: editing ? 'PUT' : 'POST',
                  body: { cidr, name, vlan: vlan ? Number(vlan) : null },
                },
                {
                  onSuccess: () => {
                    setEditing(false)
                    setName('')
                    setVlan('')
                  },
                },
              )
            }}
          >
            <label>
              Subnet name
              <input
                required
                maxLength={150}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              VLAN ID
              <input
                type="number"
                min={1}
                max={4094}
                value={vlan}
                onChange={(e) => setVlan(e.target.value)}
              />
            </label>
            <button disabled={action.isPending || !cidr}>
              {editing ? 'Save changes' : 'Add subnet'}
            </button>
            {editing && (
              <button type="button" onClick={() => setEditing(false)}>
                Cancel
              </button>
            )}
          </form>
        )}
      </Card>
      {action.isError && <ErrorState>{action.error.message}</ErrorState>}
      <div className="ipam-layout">
        <Card className="ipam-subnets">
          <h2>Subnets</h2>
          {list.isError && <ErrorState>Unable to load subnets.</ErrorState>}
          {list.isPending && <p>Loading subnets…</p>}
          {list.data?.length === 0 && <EmptyState title="No subnets yet" />}
          {list.data?.map((s) => (
            <button
              key={s.id}
              className={selected === s.id ? 'selected' : ''}
              onClick={() => {
                select(s.id)
                setOffset('0')
                setEditing(false)
              }}
            >
              <strong>{s.name}</strong>
              <span>
                {s.cidr} · {s.vlan ? `VLAN ${s.vlan}` : 'No VLAN'}
              </span>
            </button>
          ))}
        </Card>
        <Card className="ipam-detail">
          {!selected ? (
            <EmptyState title="Select a subnet" />
          ) : detail.isError ? (
            <ErrorState>Unable to load subnet.</ErrorState>
          ) : !data ? (
            <p>Loading address space…</p>
          ) : (
            <>
              <h2>{data.name}</h2>
              <p>
                {data.cidr} · {data.first} – {data.last}
              </p>
              <div className="ipam-actions">
                {canOperate && (
                  <button
                    onClick={() => {
                      setEditing(true)
                      setCidr(data.cidr)
                      setName(data.name)
                      setVlan(data.vlan?.toString() ?? '')
                    }}
                  >
                    Edit subnet
                  </button>
                )}
                {canDelete && (
                  <button
                    disabled={action.isPending}
                    onClick={() => {
                      if (window.confirm('Delete this subnet?'))
                        action.mutate(
                          { path: `/subnets/${selected}`, method: 'DELETE' },
                          { onSuccess: () => select('') },
                        )
                    }}
                  >
                    Delete subnet
                  </button>
                )}
              </div>
              <p>
                {data.occupied} / {data.capacity} occupied · {data.reserved}{' '}
                reserved · {data.conflicts} conflicts
              </p>
              <progress
                aria-label="Address utilization"
                max={100}
                value={(Number(data.occupied) / Number(data.capacity)) * 100}
              />
              {canOperate && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    action.mutate(
                      {
                        path: `/subnets/${selected}/reservations`,
                        method: 'POST',
                        body: { address, label },
                      },
                      {
                        onSuccess: () => {
                          setAddress('')
                          setLabel('')
                        },
                      },
                    )
                  }}
                >
                  <label>
                    IP address
                    <input
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </label>
                  <label>
                    Reservation label
                    <input
                      required
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                    />
                  </label>
                  <button disabled={action.isPending}>Reserve IP</button>
                </form>
              )}
              <h3>Address map</h3>
              <p className="ipam-legend">
                Free · Occupied · Reserved · Conflict
              </p>
              <div className="ipam-map">
                {data.entries.map((entry) => {
                  const state =
                    entry.devices.length > 1
                      ? 'conflict'
                      : entry.reservation
                        ? 'reserved'
                        : entry.devices.length
                          ? 'occupied'
                          : 'free'
                  return (
                    <div key={entry.address} className={`ipam-cell ${state}`}>
                      <strong>{entry.address}</strong>
                      <span>{state}</span>
                      {entry.devices.map((d) => (
                        <Link key={d.id} to={`/devices/${d.id}`}>
                          {d.name}
                        </Link>
                      ))}
                      {entry.reservation && (
                        <>
                          <span>{entry.reservation.label}</span>
                          {canDelete && (
                            <button
                              disabled={action.isPending}
                              onClick={() => {
                                if (window.confirm('Release reservation?'))
                                  action.mutate({
                                    path: `/reservations/${entry.reservation?.id}`,
                                    method: 'DELETE',
                                  })
                              }}
                            >
                              Release
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
              <div className="ipam-actions">
                <button
                  disabled={BigInt(offset) === 0n}
                  onClick={() =>
                    setOffset(
                      (BigInt(offset) > 64n
                        ? BigInt(offset) - 64n
                        : 0n
                      ).toString(),
                    )
                  }
                >
                  Previous
                </button>
                <span>Offset {offset}</span>
                <button
                  disabled={BigInt(offset) + 64n >= BigInt(data.capacity)}
                  onClick={() => setOffset((BigInt(offset) + 64n).toString())}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
