import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type ReactFlowInstance,
  type XYPosition,
  type Edge,
  type NodeChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  Waypoints,
  Network,
  Cable,
  Maximize2,
  Minimize2,
  List,
  LayoutGrid,
  Search,
  SlidersHorizontal,
  RotateCcw,
  Plus,
} from 'lucide-react'
import { Button, IconButton } from '@/components/ui/controls'
import { ErrorState, Skeleton, EmptyState } from '@/components/ui/display'
import { deviceTypes } from '@/types/statistics'
import { usePermissions } from '@/features/auth/permissions'
import {
  arrange,
  getGraph,
  writeMap,
  topologyKey,
  type Graph,
  type LinkInput,
  type MapLink,
} from './data'
import { MapNode, type DeviceNode } from './MapNode'
import { Inspector } from './Inspector'
import { ConnectionForm } from './ConnectionForm'
import './topology.css'

const nodeTypes = { device: MapNode }
const empty: Graph = { devices: [], connections: [] }
const blank: LinkInput = {
  source: '',
  target: '',
  kind: 'ethernet',
  source_interface: '',
  target_interface: '',
  description: '',
}
type Positions = Record<string, XYPosition>
export default function Topology() {
  const client = useQueryClient(),
    { canOperate, canDelete } = usePermissions()
  const [params] = useSearchParams()
  const [selected, select] = useState<string | null>(params.get('device'))
  const [search, setSearch] = useState(''),
    [type, setType] = useState(''),
    [status, setStatus] = useState(''),
    [monitor, setMonitor] = useState(''),
    [location, setLocation] = useState('')
  const [filters, setFilters] = useState(false),
    [list, setList] = useState(false),
    [expanded, expand] = useState(false)
  const [form, setForm] = useState<{ data: LinkInput; id?: string } | null>(
    null,
  )
  const [message, notify] = useState('')
  const [drafts, setDrafts] = useState<Positions>({})
  const [failedPositions, setFailedPositions] = useState<Positions>({})
  const pendingFocus = useRef<string | null>(params.get('device'))
  const flow = useRef<ReactFlowInstance<DeviceNode, Edge> | null>(null)
  const compactCanvas = window.matchMedia('(max-width: 600px)').matches
  const query = useQuery({
    queryKey: topologyKey,
    queryFn: ({ signal }) => getGraph(signal),
    refetchInterval: 15000,
    refetchOnMount: 'always',
  })
  const { devices, connections } = query.data ?? empty
  const byId = useMemo(() => new Map(devices.map((d) => [d.id, d])), [devices])
  const auto = useMemo(
    () => arrange(devices, connections),
    [devices, connections],
  )
  const filtered = useMemo(
    () =>
      devices.filter(
        (d) =>
          (!type || type === d.device_type) &&
          (!status || status === d.status) &&
          (!monitor || String(d.monitoring_enabled) === monitor) &&
          (!location || location === d.location) &&
          (d.name + ' ' + d.ip_address)
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
      ),
    [devices, type, status, monitor, location, search],
  )
  const visible = useMemo(() => new Set(filtered.map((d) => d.id)), [filtered])
  const links = useMemo(
    () =>
      connections.filter((l) => visible.has(l.source) && visible.has(l.target)),
    [connections, visible],
  )
  const baseNodes = useMemo(
    () =>
      filtered.map((d) => ({
        id: d.id,
        type: 'device' as const,
        position: d.position ?? auto.get(d.id)!,
        data: { device: d },

        ariaLabel: d.name + ' ' + d.ip_address,
      })),
    [filtered, auto],
  )
  const nodes = useMemo(
    () =>
      baseNodes.map((node) =>
        node.id === selected || drafts[node.id]
          ? {
              ...node,
              position: drafts[node.id] ?? node.position,
              selected: node.id === selected,
            }
          : node,
      ),
    [baseNodes, drafts, selected],
  )
  const edges = useMemo(
    () =>
      links.map((l) => ({
        id: l.id,
        source: l.source,
        target: l.target,
        label: l.origin,
        selected: selected === l.id,
        ariaLabel:
          l.origin +
          ' connection ' +
          byId.get(l.source)?.name +
          ' to ' +
          byId.get(l.target)?.name,
      })),
    [links, selected, byId],
  )
  const refresh = () => client.invalidateQueries({ queryKey: topologyKey })
  const save = useMutation({
    scope: { id: 'topology-layout' },
    mutationFn: (points: Positions) =>
      writeMap(
        '/positions',
        'PUT',
        Object.entries(points).map(([device_id, p]) => ({ device_id, ...p })),
      ),
    onError: (_, points) =>
      setFailedPositions((old) => ({ ...old, ...points })),
    onSuccess: async (_, points) => {
      setFailedPositions((old) =>
        Object.fromEntries(Object.entries(old).filter(([id]) => !points[id])),
      )
      await client.cancelQueries({ queryKey: topologyKey })
      client.setQueryData<Graph>(
        topologyKey,
        (g) =>
          g && {
            ...g,
            devices: g.devices.map((d) =>
              points[d.id] ? { ...d, position: points[d.id] } : d,
            ),
          },
      )
      setDrafts((old) =>
        Object.fromEntries(
          Object.entries(old).filter(([id, p]) => points[id] !== p),
        ),
      )
      notify('Layout saved.')
    },
  })
  const action = useMutation({
    mutationFn: ({
      path,
      method,
      data,
    }: {
      path: string
      method: string
      data?: LinkInput
    }) => writeMap(path, method, data),
    onSuccess: async (_, op) => {
      setForm(null)
      if (op.path === '/layout/reset') {
        setDrafts({})
        setFailedPositions({})
      }
      if (op.method === 'DELETE') select(null)
      await refresh()
      notify(
        op.path === '/layout/reset'
          ? 'Automatic layout restored.'
          : op.method === 'DELETE'
            ? 'Connection deleted.'
            : 'Connection saved.',
      )
    },
  })
  function edit(link?: MapLink, source = '', target = '') {
    action.reset()
    setForm(
      link
        ? {
            data: {
              source: link.source,
              target: link.target,
              kind: link.kind,
              description: link.description,
              source_interface: link.source_interface,
              target_interface: link.target_interface,
            },
            id: link.id,
          }
        : { data: { ...blank, source, target } },
    )
  }
  function locate(id: string) {
    select(id)
    if (list) {
      pendingFocus.current = id
      setList(false)
      return
    }
    const p = drafts[id] ?? byId.get(id)?.position ?? auto.get(id)
    if (p && !list)
      void flow.current?.setCenter(p.x + 105, p.y + 44, { zoom: 1 })
  }
  function move(changes: NodeChange<DeviceNode>[]) {
    const next: Positions = {},
      done: Positions = {}
    for (const c of changes) {
      if (c.type === 'position' && c.position && canOperate) {
        next[c.id] = c.position
        if (!c.dragging) done[c.id] = c.position
      }
      if (c.type === 'select' && c.selected) select(c.id)
    }
    if (Object.keys(next).length) setDrafts((old) => ({ ...old, ...next }))
    if (Object.keys(done).length) save.mutate(done)
  }
  const connected = new Set(connections.flatMap((l) => [l.source, l.target]))
  const metrics = [
    ['Devices', devices.length],
    ['Online', devices.filter((d) => d.status === 'online').length],
    ['Offline', devices.filter((d) => d.status === 'offline').length],
    ['Unknown', devices.filter((d) => d.status === 'unknown').length],
    ['Connections', connections.length],
    ['Isolated', devices.length - connected.size],
  ] as const
  const device = visible.has(selected ?? '') ? byId.get(selected!) : undefined,
    edge = connections.find((l) => l.id === selected)
  return (
    <section
      className={'topology ' + (expanded ? 'expanded' : '')}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !form) expand(false)
      }}
    >
      <header className="topo-heading">
        <div className="topo-emblem">
          <Waypoints size={28} />
        </div>
        <div>
          <h1>Network Topology</h1>
          <p>Inventory devices and their manually recorded connections.</p>
        </div>
        {canOperate && (
          <Button
            className="topo-primary"
            disabled={devices.length < 2}
            onClick={() => edit(undefined, device?.id)}
          >
            {' '}
            <Plus size={16} />
            New connection
          </Button>
        )}
      </header>
      {query.isError && (
        <ErrorState>
          Unable to load topology.{' '}
          <Button onClick={() => void refresh()}>Retry</Button>
        </ErrorState>
      )}
      {query.isPending ? (
        <Skeleton label="Loading topology" />
      ) : (
        query.data && (
          <>
            <dl className="topo-metrics" aria-label="Inventory totals">
              {metrics.map(([label, n]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className={label.toLowerCase()}>{n}</dd>
                </div>
              ))}
            </dl>
            <div className="topo-workbench">
              <div className="topo-toolbar">
                <h2>
                  <Network size={17} />
                  Inventory map
                </h2>
                <div className="topo-switch">
                  <Button aria-pressed={!list} onClick={() => setList(false)}>
                    <LayoutGrid size={14} />
                    Map
                  </Button>
                  <Button aria-pressed={list} onClick={() => setList(true)}>
                    <List size={14} />
                    List
                  </Button>
                </div>
                <IconButton
                  label={expanded ? 'Exit expanded view' : 'Expand map'}
                  onClick={() => expand(!expanded)}
                >
                  {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </IconButton>
              </div>
              <div className="topo-filterbar">
                <label className="topo-search">
                  <Search size={15} />
                  <input
                    aria-label="Search devices"
                    placeholder="Search name or IP"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <Button
                  aria-expanded={filters}
                  onClick={() => setFilters(!filters)}
                >
                  <SlidersHorizontal size={15} />
                  Filters
                </Button>
                {canOperate && (
                  <Button
                    disabled={
                      save.isPending || action.isPending || !devices.length
                    }
                    onClick={() => {
                      if (
                        window.confirm(
                          'Restore automatic layout for all devices?',
                        )
                      )
                        action.mutate({ path: '/layout/reset', method: 'POST' })
                    }}
                  >
                    <RotateCcw size={15} />
                    Auto layout
                  </Button>
                )}
              </div>
              {filters && (
                <div className="topo-filters">
                  {[
                    {
                      label: 'Type',
                      value: type,
                      set: setType,
                      options: deviceTypes,
                    },
                    {
                      label: 'Status',
                      value: status,
                      set: setStatus,
                      options: ['online', 'offline', 'unknown'],
                    },
                    {
                      label: 'Monitoring',
                      value: monitor,
                      set: setMonitor,
                      options: ['true', 'false'],
                    },
                    {
                      label: 'Location',
                      value: location,
                      set: setLocation,
                      options: [
                        ...new Set(
                          devices
                            .map((d) => d.location)
                            .filter((v): v is string => !!v),
                        ),
                      ].sort(),
                    },
                  ].map((f) => (
                    <label key={f.label}>
                      {f.label}
                      <select
                        aria-label={f.label}
                        value={f.value}
                        onChange={(e) => f.set(e.target.value)}
                      >
                        <option value="">All</option>
                        {f.options.map((o) => (
                          <option value={o} key={o}>
                            {o === 'true'
                              ? 'Enabled'
                              : o === 'false'
                                ? 'Disabled'
                                : o.replace('_', ' ')}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              <div
                className={'topo-body ' + (device || edge ? 'inspected' : '')}
              >
                {!nodes.length ? (
                  <EmptyState
                    title={
                      devices.length
                        ? 'No matching devices'
                        : 'Inventory is empty'
                    }
                  >
                    <p>
                      {devices.length
                        ? 'Adjust the search or filters.'
                        : 'Add a device in Devices or import a responding host from Discovery.'}
                    </p>
                  </EmptyState>
                ) : list ? (
                  <div className="topo-list">
                    <h3>Devices</h3>
                    {filtered.map((d) => (
                      <button
                        key={d.id}
                        aria-pressed={selected === d.id}
                        className="topo-item"
                        onClick={() => select(d.id)}
                      >
                        {d.name}
                        <code>{d.ip_address}</code>
                        <small>{d.status}</small>
                      </button>
                    ))}
                    <h3>Connections</h3>
                    {links.length ? (
                      links.map((l) => (
                        <button
                          key={l.id}
                          className="topo-item"
                          onClick={() => select(l.id)}
                        >
                          <Cable size={15} />
                          {byId.get(l.source)?.name} ↔{' '}
                          {byId.get(l.target)?.name}
                          <small>{l.origin}</small>
                        </button>
                      ))
                    ) : (
                      <p>No recorded connections.</p>
                    )}
                  </div>
                ) : (
                  <div className="topo-canvas">
                    <ReactFlow<DeviceNode, Edge>
                      nodes={nodes}
                      edges={edges}
                      nodeTypes={nodeTypes}
                      colorMode="dark"
                      fitView
                      minZoom={0.05}
                      attributionPosition="top-right"
                      fitViewOptions={
                        compactCanvas
                          ? {
                              nodes: nodes.slice(0, 2),
                              minZoom: 0.75,
                              maxZoom: 0.9,
                              padding: 0.1,
                            }
                          : { maxZoom: 1, padding: 0.18 }
                      }
                      nodesConnectable={canOperate}
                      nodesDraggable={canOperate && !action.isPending}
                      deleteKeyCode={null}
                      multiSelectionKeyCode={null}
                      onInit={(instance) => {
                        flow.current = instance
                        if (pendingFocus.current) {
                          locate(pendingFocus.current)
                          pendingFocus.current = null
                        }
                      }}
                      onNodesChange={move}
                      onNodeClick={(_, n) => select(n.id)}
                      onEdgeClick={(_, e) => select(e.id)}
                      onEdgesChange={(changes) =>
                        changes.forEach((c) => {
                          if (c.type === 'select' && c.selected) select(c.id)
                        })
                      }
                      onPaneClick={() => select(null)}
                      onConnect={({ source, target }) => {
                        if (canOperate && source !== target)
                          edit(undefined, source, target)
                      }}
                    >
                      <Background gap={22} size={1.4} color="#365169" />
                      <Controls showInteractive={false} />
                      <MiniMap
                        style={{
                          width: compactCanvas ? 80 : 110,
                          height: compactCanvas ? 54 : 72,
                        }}
                        pannable
                        zoomable
                        ariaLabel="Map overview"
                      />
                    </ReactFlow>
                  </div>
                )}
                <Inspector
                  device={device}
                  edge={edge}
                  devices={byId}
                  links={connections}
                  close={() => select(null)}
                  selectLink={select}
                  locate={locate}
                  edit={edit}
                  busy={action.isPending}
                  remove={(l) => {
                    if (
                      canDelete &&
                      window.confirm('Delete this manual connection?')
                    )
                      action.mutate({
                        path: '/connections/' + l.id,
                        method: 'DELETE',
                      })
                  }}
                />
              </div>
              <footer className="topo-foot">
                <span>
                  {filtered.length} of {devices.length} devices · {links.length}{' '}
                  connections shown
                </span>
                {!!filtered.length && (
                  <select
                    aria-label="Locate device"
                    value={device?.id ?? ''}
                    onChange={(e) => {
                      if (e.target.value) locate(e.target.value)
                    }}
                  >
                    <option value="">Locate device…</option>
                    {filtered.map((d) => (
                      <option value={d.id} key={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                )}
              </footer>
            </div>
            {Object.keys(failedPositions).some((id) => byId.has(id)) && (
              <ErrorState>
                Position changes are unsaved.{' '}
                <Button
                  disabled={save.isPending}
                  onClick={() =>
                    save.mutate(
                      Object.fromEntries(
                        Object.keys(failedPositions)
                          .filter((id) => byId.has(id))
                          .map((id) => [id, drafts[id] ?? failedPositions[id]]),
                      ),
                    )
                  }
                >
                  Retry save
                </Button>
              </ErrorState>
            )}
            {action.isError && !form && (
              <ErrorState>{action.error.message}</ErrorState>
            )}
            <span role="status" className="topo-feedback">
              {save.isPending ? 'Saving layout…' : message}
            </span>
          </>
        )
      )}
      {form && (
        <ConnectionForm
          devices={devices}
          initial={form.data}
          editing={!!form.id}
          busy={action.isPending}
          error={action.isError ? action.error.message : ''}
          close={() => {
            setForm(null)
            action.reset()
          }}
          save={(data) =>
            action.mutate({
              path: '/connections' + (form.id ? '/' + form.id : ''),
              method: form.id ? 'PUT' : 'POST',
              data,
            })
          }
        />
      )}
    </section>
  )
}
