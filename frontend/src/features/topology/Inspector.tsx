import { Link } from 'react-router-dom'
import { ArrowUpRight, Cable, LocateFixed, X } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/controls'
import { StatusBadge } from '@/components/ui/display'
import { usePermissions } from '@/features/auth/permissions'
import { icons } from './MapNode'
import type { MapDevice, MapLink } from './data'

export function Inspector({
  device,
  edge,
  devices,
  links,
  close,
  selectLink,
  locate,
  edit,
  remove,
  busy,
}: {
  device?: MapDevice
  edge?: MapLink
  devices: Map<string, MapDevice>
  links: MapLink[]
  close: () => void
  selectLink: (id: string) => void
  locate: (id: string) => void
  edit: (link: MapLink) => void
  remove: (link: MapLink) => void
  busy: boolean
}) {
  const { canOperate, canDelete } = usePermissions()
  if (!device && !edge) return null
  const Icon = device ? icons[device.device_type] : Cable
  const facts = device
    ? {
        Type: device.device_type.replace('_', ' '),
        'IP address': device.ip_address,
        'MAC address': device.mac_address,
        Hostname: device.hostname,
        Manufacturer: device.manufacturer,
        Model: device.model,
        Location: device.location,
        Monitoring: device.monitoring_enabled ? 'Enabled' : 'Disabled',
        'Last seen': device.last_seen_at
          ? new Date(device.last_seen_at).toLocaleString()
          : null,
        'Latest latency':
          device.latency_avg_ms == null ? null : device.latency_avg_ms + ' ms',
      }
    : {
        Source: devices.get(edge!.source)?.name,
        'Source interface': edge!.source_interface,
        Destination: devices.get(edge!.target)?.name,
        'Destination interface': edge!.target_interface,
        Type: edge!.kind,
        Origin: edge!.origin,
        Description: edge!.description,
        Updated: new Date(edge!.updated_at).toLocaleString(),
      }
  return (
    <aside className="topo-inspector" aria-label="Details panel">
      <header>
        <span className="map-glyph">
          <Icon size={20} />
        </span>
        <IconButton label="Close details" onClick={close}>
          <X size={16} />
        </IconButton>
      </header>
      <h3>{device?.name || edge?.description || 'Manual connection'}</h3>
      {device && <StatusBadge status={device.status} />}
      <dl>
        {Object.entries(facts).map(([key, v]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{v || '—'}</dd>
          </div>
        ))}
      </dl>
      {device ? (
        <>
          <h4>Connections</h4>
          {links
            .filter((l) => l.source === device.id || l.target === device.id)
            .map((l) => (
              <button
                key={l.id}
                className="topo-item"
                onClick={() => selectLink(l.id)}
              >
                <Cable size={15} />
                {
                  devices.get(l.source === device.id ? l.target : l.source)
                    ?.name
                }
                <small>{l.origin}</small>
              </button>
            ))}
          {!links.some(
            (l) => l.source === device.id || l.target === device.id,
          ) && <p>No connections recorded.</p>}
          <footer>
            <Button onClick={() => locate(device.id)}>
              <LocateFixed size={15} />
              Locate
            </Button>
            <Link to={'/devices/' + device.id}>
              Device details <ArrowUpRight size={16} />
            </Link>
          </footer>
        </>
      ) : (
        <footer>
          {canOperate && (
            <Button disabled={busy} onClick={() => edit(edge!)}>
              Edit connection
            </Button>
          )}
          {canDelete && (
            <Button disabled={busy} onClick={() => remove(edge!)}>
              Delete
            </Button>
          )}
        </footer>
      )}
    </aside>
  )
}
