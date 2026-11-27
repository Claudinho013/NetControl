import { memo } from 'react'
import { Boxes, RadioTower } from 'lucide-react'
import {
  Card,
  EmptyState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/display'
import type { Inventory, TypeCount } from '@/types/statistics'
const statuses = ['online', 'offline', 'unknown'] as const
function Heading({ title, icon }: { title: string; icon: React.ReactNode }) {
  return (
    <div className="chart-heading">
      <span className="heading-icon">{icon}</span>
      <h2>{title}</h2>
    </div>
  )
}
export const StatusPanel = memo(function StatusPanel({
  inventory: i,
  failed,
}: {
  inventory?: Inventory
  failed: boolean
}) {
  const degrees = (n: number) => (i?.devices ? (n / i.devices) * 360 : 0)
  const online = degrees(i?.online ?? 0),
    known = degrees((i?.online ?? 0) + (i?.offline ?? 0))
  return (
    <Card className="status-panel">
      <Heading title="Current device status" icon={<RadioTower size={17} />} />
      {i ? (
        <>
          <span className="sr-only">{i.devices} total devices</span>
          <div
            className="ring"
            aria-hidden="true"
            style={{
              background: i.devices
                ? `conic-gradient(var(--color-online) 0 ${online}deg,var(--color-offline) ${online}deg ${known}deg,var(--color-unknown) ${known}deg)`
                : 'var(--color-line)',
            }}
          >
            <div>
              <strong>{i.devices}</strong>
              <small>DEVICES</small>
            </div>
          </div>
          <ul className="status-list">
            {statuses.map((s) => (
              <li key={s}>
                <StatusBadge status={s} />
                <b>{i[s]}</b>
              </li>
            ))}
          </ul>
        </>
      ) : failed ? (
        <p className="no-result">Inventory unavailable</p>
      ) : (
        <Skeleton label="Loading device status" />
      )}
    </Card>
  )
})
export const Coverage = memo(function Coverage({
  inventory: i,
  failed,
}: {
  inventory?: Inventory
  failed: boolean
}) {
  return (
    <Card>
      <Heading title="Monitoring coverage" icon={<RadioTower size={17} />} />
      {i ? (
        <div className="coverage">
          <div className="coverage-number">
            {i.monitoring_enabled}
            <small> / {i.devices} enabled</small>
          </div>
          <div className="bar">
            <i
              style={{
                width: `${i.devices ? (100 * i.monitoring_enabled) / i.devices : 0}%`,
              }}
            />
          </div>
          <dl>
            {[
              ['Enabled', i.monitoring_enabled],
              ['Disabled', i.monitoring_disabled],
              ['Never checked', i.never_checked],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : failed ? (
        <p className="no-result">Inventory unavailable</p>
      ) : (
        <Skeleton label="Loading coverage" />
      )}
    </Card>
  )
})
export const TypesPanel = memo(function TypesPanel({
  items,
  failed,
}: {
  items?: TypeCount[]
  failed: boolean
}) {
  const max = Math.max(0, ...(items ?? []).map((t) => t.count))
  return (
    <Card>
      <Heading title="Device types" icon={<Boxes size={17} />} />
      {items ? (
        max ? (
          <ul className="types-list">
            {[...items]
              .sort((a, b) => b.count - a.count)
              .map((t) => (
                <li key={t.device_type}>
                  <span>{t.device_type.replace('_', ' ')}</span>
                  <div className="bar">
                    <i style={{ width: `${(100 * t.count) / max}%` }} />
                  </div>
                  <b>{t.count}</b>
                </li>
              ))}
          </ul>
        ) : (
          <EmptyState title="No devices">
            <p>Type distribution appears when devices are registered.</p>
          </EmptyState>
        )
      ) : failed ? (
        <p className="no-result">Device types unavailable</p>
      ) : (
        <Skeleton label="Loading device types" />
      )}
    </Card>
  )
})
