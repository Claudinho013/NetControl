import { usePermissions } from '@/features/auth/permissions'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, Pencil, Plus, Trash2, Server } from 'lucide-react'
import { Button, IconButton, Input, Select } from '@/components/ui/controls'
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '@/components/ui/display'
import { Table, Pagination } from '@/components/ui/table'
import { ApiError } from '@/lib/http'
import {
  listDevices,
  saveDevice,
  deleteDevice,
  checkDevice,
  type Device,
  type DeviceInput,
} from '@/services/devices'
import { deviceTypes } from '@/types/statistics'
import './devices.css'

const blank: DeviceInput = {
  name: '',
  ip_address: '',
  device_type: 'other',
  monitoring_enabled: true,
  hostname: null,
  mac_address: null,
  manufacturer: null,
  model: null,
  location: null,
  description: null,
}
const optional = [
  'hostname',
  'mac_address',
  'manufacturer',
  'model',
  'location',
  'description',
] as const
const size = 20
function message(e: unknown) {
  if (e instanceof ApiError) {
    if (e.status === 422)
      return 'Invalid input. Check the host IP, MAC address and required fields.'
    if (e.status === 429)
      return 'Check limit reached. Wait before trying again.'
    if (e.status === 409)
      return 'Device changed or monitoring is unavailable. Refresh and try again.'
    if (e.status === 403)
      return 'This address is not authorized for monitoring.'
  }
  return e instanceof Error ? e.message : 'Request failed.'
}
export function Devices() {
  const { canOperate, canDelete } = usePermissions()
  const client = useQueryClient()
  const [name, setName] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [enabled, setEnabled] = useState('')
  const [page, setPage] = useState(1)
  const [editor, setEditor] = useState<{
    id?: string
    input: DeviceInput
  } | null>(null)
  const [notice, setNotice] = useState('')
  const params = new URLSearchParams({
    offset: String((page - 1) * size),
    limit: String(size),
  })
  if (name.trim()) params.set('name', name.trim())
  if (type) params.set('device_type', type)
  if (status) params.set('status', status)
  if (enabled) params.set('monitoring_enabled', enabled)
  const query = useQuery({
    queryKey: ['devices', params.toString()],
    queryFn: ({ signal }) => listDevices(params, signal),
    refetchInterval: 15000,
  })
  const mutation = useMutation({
    mutationFn: async (
      action:
        | { kind: 'save'; input: DeviceInput; id?: string }
        | { kind: 'delete' | 'check'; id: string },
    ) => {
      if (action.kind === 'save') {
        await saveDevice(action.input, action.id)
        return 'Device saved.'
      }
      if (action.kind === 'delete') {
        await deleteDevice(action.id)
        return 'Device deleted.'
      }
      return `Check completed: ${await checkDevice(action.id)}.`
    },
    onSuccess: async (result, action) => {
      setNotice(result)
      if (action.kind === 'save') setEditor(null)
      if (action.kind === 'delete') setPage(1)
      await Promise.all([
        client.invalidateQueries({ queryKey: ['devices'] }),
        client.invalidateQueries({ queryKey: ['statistics'] }),
      ])
    },
    onError: () => {
      setNotice('')
      void client.invalidateQueries({ queryKey: ['devices'] })
      void client.invalidateQueries({ queryKey: ['statistics'] })
    },
  })
  const busy = mutation.isPending
  function edit(d: Device) {
    const input: DeviceInput = {
      name: d.name,
      ip_address: d.ip_address,
      device_type: d.device_type,
      monitoring_enabled: d.monitoring_enabled,
      hostname: d.hostname,
      mac_address: d.mac_address,
      manufacturer: d.manufacturer,
      model: d.model,
      location: d.location,
      description: d.description,
    }
    mutation.reset()
    setNotice('')
    setEditor({ id: d.id, input })
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (editor && !busy)
      mutation.mutate({
        kind: 'save',
        id: editor.id,
        input: {
          ...editor.input,
          name: editor.input.name.trim(),
          ip_address: editor.input.ip_address.trim(),
        },
      })
  }
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / size))
  return (
    <div className="devices-page">
      <PageHeader
        title="Devices"
        description="Manage and monitor your network devices."
        action={
          canOperate ? (
            <Button
              disabled={busy}
              onClick={() => {
                mutation.reset()
                setNotice('')
                setEditor({ input: { ...blank } })
              }}
            >
              <Plus size={16} /> Add device
            </Button>
          ) : undefined
        }
      />
      {notice && <p role="status">{notice}</p>}
      {mutation.isError && (
        <ErrorState>
          {message(mutation.error)} Refresh before retrying if the result is
          uncertain.
        </ErrorState>
      )}
      {canOperate && editor && (
        <Card className="device-editor">
          <h2>{editor.id ? 'Edit device' : 'Add device'}</h2>
          <form onSubmit={submit}>
            <fieldset disabled={busy} className="device-fields">
              <div className="device-form-field">
                Name
                <Input
                  label="Name"
                  required
                  maxLength={150}
                  value={editor.input.name}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      input: { ...editor.input, name: e.target.value },
                    })
                  }
                />
              </div>
              <div className="device-form-field">
                IP address
                <Input
                  label="IP address"
                  required
                  value={editor.input.ip_address}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      input: { ...editor.input, ip_address: e.target.value },
                    })
                  }
                />
              </div>
              <div className="device-form-field">
                Device type
                <Select
                  label="Device type"
                  value={editor.input.device_type}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      input: {
                        ...editor.input,
                        device_type: e.target
                          .value as DeviceInput['device_type'],
                      },
                    })
                  }
                >
                  {deviceTypes.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </div>
              {optional.map((k) => (
                <div className="device-form-field" key={k}>
                  {k.replaceAll('_', ' ')}
                  <Input
                    label={k}
                    maxLength={k === 'hostname' ? 253 : undefined}
                    value={editor.input[k] ?? ''}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        input: { ...editor.input, [k]: e.target.value || null },
                      })
                    }
                  />
                </div>
              ))}
              <label className="device-toggle">
                <input
                  type="checkbox"
                  checked={editor.input.monitoring_enabled}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      input: {
                        ...editor.input,
                        monitoring_enabled: e.target.checked,
                      },
                    })
                  }
                />{' '}
                Monitoring enabled
              </label>
            </fieldset>
            <div className="device-actions">
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save device'}
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  setEditor(null)
                  mutation.reset()
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}
      <Card className="device-list">
        <div className="device-filters">
          <Input
            label="Search by name"
            placeholder="Search by name…"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setPage(1)
            }}
          />
          <Select
            label="Device type"
            value={type}
            onChange={(e) => {
              setType(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All types</option>
            {deviceTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
          <Select
            label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All statuses</option>
            {['online', 'offline', 'unknown'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <Select
            label="Monitoring"
            value={enabled}
            onChange={(e) => {
              setEnabled(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All monitoring</option>
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </Select>
          <Button
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            Refresh
          </Button>
        </div>
        {query.isPending && <LoadingState>Loading devices…</LoadingState>}
        {query.isError && (
          <ErrorState>
            {message(query.error)}{' '}
            {query.data ? 'Showing last successful results.' : ''}
          </ErrorState>
        )}
        {query.data &&
          (query.data.items.length === 0 ? (
            <EmptyState title="No devices found">
              {page > 1 ? (
                <Button onClick={() => setPage(1)}>First page</Button>
              ) : (
                'Add a device or change the filters.'
              )}
            </EmptyState>
          ) : (
            <div
              className="device-table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Device table"
            >
              <Table label="Network devices">
                <thead>
                  <tr>
                    {[
                      'Device',
                      'IP address',
                      'Status',
                      'Monitoring',
                      'Last seen',
                      'Actions',
                    ].map((h) => (
                      <th key={h} scope="col">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((d) => (
                    <tr key={d.id}>
                      <th scope="row">
                        <Server size={15} />{' '}
                        <Link
                          className="device-detail-link"
                          to={`/devices/${d.id}`}
                        >
                          {d.name}
                        </Link>
                        <small>{d.device_type}</small>
                      </th>
                      <td>{d.ip_address}</td>
                      <td>
                        <StatusBadge status={d.status} />
                      </td>
                      <td>{d.monitoring_enabled ? 'Enabled' : 'Disabled'}</td>
                      <td>
                        {d.last_seen_at
                          ? new Date(d.last_seen_at).toLocaleString()
                          : 'Never'}
                      </td>
                      <td>
                        <div className="device-actions">
                          {!canOperate && (
                            <span className="nc-readonly">Read only</span>
                          )}
                          {canOperate && (
                            <>
                              <IconButton
                                label={`Check ${d.name}`}
                                disabled={
                                  busy ||
                                  query.isError ||
                                  !d.monitoring_enabled ||
                                  !!editor
                                }
                                onClick={() =>
                                  mutation.mutate({ kind: 'check', id: d.id })
                                }
                              >
                                <Activity size={16} />
                              </IconButton>
                              <IconButton
                                label={`Edit ${d.name}`}
                                disabled={busy || query.isError || !!editor}
                                onClick={() => edit(d)}
                              >
                                <Pencil size={16} />
                              </IconButton>
                            </>
                          )}
                          {canDelete && (
                            <IconButton
                              label={`Delete ${d.name}`}
                              disabled={busy || query.isError || !!editor}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Delete ${d.name} and its entire check history? This cannot be undone.`,
                                  )
                                )
                                  mutation.mutate({ kind: 'delete', id: d.id })
                              }}
                            >
                              <Trash2 size={16} />
                            </IconButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          ))}
        {query.data && (
          <div className="table-foot">
            <span>{query.data.total} matching devices</span>
            <Pagination page={page} pages={pages} onChange={setPage} />
          </div>
        )}
        {busy && <LoadingState>Working…</LoadingState>}
      </Card>
      <p className="device-note">
        Status reflects the last recorded check. Only authorized addresses can
        be monitored.
      </p>
    </div>
  )
}
