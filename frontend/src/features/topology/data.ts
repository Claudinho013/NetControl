import { request } from '@/lib/http'
import type { Device } from '@/services/devices'
import type { XYPosition } from '@xyflow/react'

export type MapDevice = Device & {
  position: XYPosition | null
  latency_avg_ms: number | null
}
export const kinds = [
  'ethernet',
  'fiber',
  'wireless',
  'virtual',
  'other',
] as const
export type LinkInput = {
  source: string
  target: string
  kind: (typeof kinds)[number]
  description: string
  source_interface: string
  target_interface: string
}
export type MapLink = LinkInput & {
  id: string
  origin: string
  created_at: string
  updated_at: string
}
export type Graph = { devices: MapDevice[]; connections: MapLink[] }
export const topologyKey = ['topology'] as const
const base = '/api/v1/topology'
export function getGraph(signal: AbortSignal) {
  return request(base, {
    signal,
    cache: 'no-store',
    decode(value): Graph {
      const graph = value as Graph | null
      if (!Array.isArray(graph?.devices) || !Array.isArray(graph.connections))
        throw new Error('Invalid topology response.')
      return graph
    },
  })
}
export function writeMap(path: string, method: string, data?: unknown) {
  return request(base + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    decode: () => undefined,
  })
}

// Components use stable UUID order. Circles have no root or implied direction.
export function arrange(devices: MapDevice[], links: MapLink[]) {
  const neighbors = new Map(devices.map((d) => [d.id, [] as string[]]))
  for (const { source, target } of links) {
    neighbors.get(source)?.push(target)
    neighbors.get(target)?.push(source)
  }
  const ordered = [...neighbors.keys()].sort()
  const seen = new Set<string>()
  const positions = new Map<string, XYPosition>()
  const isolated: string[] = []
  let offsetX = 0,
    offsetY = 0,
    rowHeight = 0
  const maxWidth = Math.max(1000, Math.ceil(Math.sqrt(devices.length)) * 300)
  function place(ids: string[], circle: boolean) {
    const columns = Math.ceil(Math.sqrt(ids.length))
    const radius = Math.max(155, (ids.length * 300) / (2 * Math.PI))
    const width = circle ? 2 * radius + 250 : columns * 260
    const height = circle
      ? 2 * radius + 105
      : Math.ceil(ids.length / columns) * 135
    if (offsetX && offsetX + width > maxWidth) {
      offsetX = 0
      offsetY += rowHeight + 80
      rowHeight = 0
    }
    ids.forEach((id, i) => {
      const angle = (i * Math.PI * 2) / ids.length
      positions.set(id, {
        x:
          offsetX +
          (circle ? radius * (1 - Math.cos(angle)) : (i % columns) * 260),
        y:
          offsetY +
          (circle
            ? radius * (1 - Math.sin(angle))
            : Math.floor(i / columns) * 135),
      })
    })
    offsetX += width + 80
    rowHeight = Math.max(rowHeight, height)
  }
  for (const id of ordered) {
    if (seen.has(id)) continue
    if (!neighbors.get(id)?.length) {
      isolated.push(id)
      continue
    }
    const component = [id]
    seen.add(id)
    for (const current of component) {
      for (const next of neighbors.get(current)!.sort()) {
        if (!seen.has(next)) {
          seen.add(next)
          component.push(next)
        }
      }
    }
    place(component, component.length <= 10)
  }
  if (isolated.length) place(isolated, false)
  return positions
}
