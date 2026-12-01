import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import {
  Router,
  Network,
  BrickWall,
  Server,
  Monitor,
  Wifi,
  Printer,
  Cpu,
  Box,
} from 'lucide-react'
import type { MapDevice } from './data'
export const icons = {
  router: Router,
  switch: Network,
  firewall: BrickWall,
  server: Server,
  workstation: Monitor,
  access_point: Wifi,
  printer: Printer,
  iot: Cpu,
  other: Box,
}
export type DeviceNode = Node<{ device: MapDevice }, 'device'>
export const MapNode = memo(function MapNode({
  data,
  selected,
  isConnectable,
}: NodeProps<DeviceNode>) {
  const d = data.device,
    Icon = icons[d.device_type]
  return (
    <div
      className={'map-node ' + (selected ? 'chosen' : '')}
      title={d.name + ' · ' + d.ip_address}
    >
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={isConnectable}
      />
      <span className="map-glyph">
        <Icon size={19} />
      </span>
      <div className="map-node-text">
        <strong>{d.name}</strong>
        <code>{d.ip_address}</code>
      </div>
      <small className={'map-state ' + d.status}>
        {d.status}
        {!d.monitoring_enabled && ' · Monitoring off'}
      </small>
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={isConnectable}
      />
    </div>
  )
})
