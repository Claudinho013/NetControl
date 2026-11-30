import { ApiError, request } from '@/lib/http'
import { deviceTypes, type DeviceType } from '@/types/statistics'

export type DeviceStatus = 'online' | 'offline' | 'unknown'
export interface DeviceInput {
  name: string
  ip_address: string
  device_type: DeviceType
  monitoring_enabled: boolean
  hostname: string | null
  mac_address: string | null
  manufacturer: string | null
  model: string | null
  location: string | null
  description: string | null
}
export interface Device extends DeviceInput {
  id: string
  status: DeviceStatus
  last_seen_at: string | null
  created_at: string
  updated_at: string
}
interface DevicePage {
  items: Device[]
  total: number
  offset: number
  limit: number
}
const base = '/api/v1/devices'
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null
const nullable = (v: unknown) => v === null || typeof v === 'string'
function device(v: unknown): Device {
  if (
    !record(v) ||
    !['id', 'name', 'ip_address', 'created_at', 'updated_at'].every(
      (k) => typeof v[k] === 'string',
    ) ||
    ![
      'hostname',
      'mac_address',
      'manufacturer',
      'model',
      'location',
      'description',
      'last_seen_at',
    ].every((k) => nullable(v[k])) ||
    !deviceTypes.some((t) => t === v.device_type) ||
    !['online', 'offline', 'unknown'].some((s) => s === v.status) ||
    typeof v.monitoring_enabled !== 'boolean'
  )
    throw new ApiError('Unexpected device response.')
  return v as unknown as Device
}
export function listDevices(params: URLSearchParams, signal: AbortSignal) {
  return request<DevicePage>(`${base}?${params}`, {
    signal,
    cache: 'no-store',
    decode(v) {
      if (
        !record(v) ||
        !Array.isArray(v.items) ||
        typeof v.total !== 'number' ||
        typeof v.offset !== 'number' ||
        typeof v.limit !== 'number'
      )
        throw new ApiError('Unexpected device list.')
      return {
        items: v.items.map(device),
        total: v.total,
        offset: v.offset,
        limit: v.limit,
      }
    },
  })
}
export function saveDevice(input: DeviceInput, id?: string) {
  return request<Device>(id ? `${base}/${encodeURIComponent(id)}` : base, {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    decode: device,
  })
}
export function deleteDevice(id: string) {
  return request<void>(`${base}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    decode(v) {
      if (v !== undefined) throw new ApiError('Unexpected delete response.')
    },
  })
}
export function checkDevice(id: string) {
  return request<DeviceStatus>(`${base}/${encodeURIComponent(id)}/check`, {
    method: 'POST',
    timeoutMs: 20000,
    decode(v) {
      if (
        !record(v) ||
        (v.status !== 'online' &&
          v.status !== 'offline' &&
          v.status !== 'unknown')
      )
        throw new ApiError('Unexpected check response.')
      return v.status
    },
  })
}

export function fetchDevice(id: string, signal: AbortSignal) {
  return request<Device>(`${base}/${encodeURIComponent(id)}`, {
    signal,
    cache: 'no-store',
    decode: device,
  })
}
export interface DeviceCheck {
  id: string
  checked_at: string
  status: DeviceStatus
  latency_avg_ms: string | null
  packet_loss: string | null
  packets_sent: number | null
  packets_received: number | null
  error_message: string | null
}
export function fetchChecks(id: string, page: number, signal: AbortSignal) {
  return request<{ items: DeviceCheck[]; total: number }>(
    `${base}/${encodeURIComponent(id)}/checks?offset=${(page - 1) * 20}&limit=20`,
    {
      signal,
      cache: 'no-store',
      decode(v) {
        if (
          !record(v) ||
          !Array.isArray(v.items) ||
          typeof v.total !== 'number' ||
          !Number.isSafeInteger(v.total) ||
          v.total < 0
        )
          throw new ApiError('Unexpected check history.')
        const items = v.items.map((item: unknown) => {
          if (
            !record(item) ||
            item.device_id !== id ||
            typeof item.id !== 'string' ||
            typeof item.checked_at !== 'string' ||
            !Number.isFinite(Date.parse(item.checked_at)) ||
            !['online', 'offline', 'unknown'].some((s) => s === item.status) ||
            !['latency_avg_ms', 'packet_loss'].every(
              (k) =>
                item[k] === null ||
                (typeof item[k] === 'string' &&
                  Number.isFinite(Number(item[k]))),
            ) ||
            !['packets_sent', 'packets_received'].every(
              (k) =>
                item[k] === null ||
                (typeof item[k] === 'number' && Number.isSafeInteger(item[k])),
            ) ||
            !nullable(item.error_message)
          )
            throw new ApiError('Unexpected check response.')
          return item as unknown as DeviceCheck
        })
        return { items, total: v.total }
      },
    },
  )
}
