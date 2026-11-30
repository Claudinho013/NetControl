import { ApiError, request } from '@/lib/http'
import {
  deviceTypes,
  intervals,
  type Period,
  type Overview,
  type Timeseries,
  type TypeCount,
  type Inventory,
  type Metrics,
  type Window,
} from '@/types/statistics'
const base = '/api/v1/statistics'
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null
const count = (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const date = (v: unknown): v is string =>
  typeof v === 'string' && Number.isFinite(Date.parse(v))
function metrics(v: unknown): v is Metrics {
  return (
    record(v) &&
    ['checks', 'online', 'offline', 'unknown'].every((k) => count(v[k])) &&
    ['availability_pct', 'latency_avg_ms', 'packet_loss_pct'].every(
      (k) =>
        v[k] === null || (typeof v[k] === 'number' && Number.isFinite(v[k])),
    )
  )
}
function inventory(v: unknown): v is Inventory {
  return (
    record(v) &&
    [
      'devices',
      'online',
      'offline',
      'unknown',
      'monitoring_enabled',
      'monitoring_disabled',
      'never_checked',
    ].every((k) => count(v[k]))
  )
}
function windowValue(v: unknown, period: Period): v is Window {
  return record(v) && v.period === period && date(v.start) && date(v.end)
}
function invalid(): never {
  throw new ApiError('Unexpected statistics response.')
}
export function fetchOverview(period: Period, signal: AbortSignal) {
  return request<Overview>(`${base}/overview?period=${period}`, {
    signal,
    cache: 'no-store',
    decode(v) {
      if (
        !record(v) ||
        !windowValue(v.window, period) ||
        !date(v.generated_at) ||
        !inventory(v.inventory) ||
        !metrics(v.history)
      )
        return invalid()
      return {
        window: v.window,
        generated_at: v.generated_at,
        inventory: v.inventory,
        history: v.history,
      }
    },
  })
}
export function fetchTimeseries(
  period: Period,
  signal: AbortSignal,
  deviceId?: string,
) {
  const interval = intervals[period]
  return request<Timeseries>(
    `${deviceId ? `/api/v1/devices/${encodeURIComponent(deviceId)}/statistics` : base}/timeseries?period=${period}&interval=${interval}`,
    {
      signal,
      cache: 'no-store',
      decode(v) {
        if (
          !record(v) ||
          !windowValue(v.window, period) ||
          v.interval !== interval ||
          !Array.isArray(v.points)
        )
          return invalid()
        const points = v.points.map((p: unknown) => {
          if (!record(p) || !date(p.timestamp) || !metrics(p)) return invalid()
          return { ...p, timestamp: p.timestamp }
        })
        return { window: v.window, interval, points }
      },
    },
  )
}
export function fetchDeviceTypes(signal: AbortSignal) {
  return request<TypeCount[]>(base + '/device-types', {
    signal,
    cache: 'no-store',
    decode(v) {
      if (
        !Array.isArray(v) ||
        !v.every(
          (item: unknown): item is TypeCount =>
            record(item) &&
            deviceTypes.some((t) => t === item.device_type) &&
            count(item.count),
        )
      )
        return invalid()
      return v
    },
  })
}

export function fetchDeviceStatistics(
  id: string,
  period: Period,
  signal: AbortSignal,
) {
  return request<Metrics>(
    `/api/v1/devices/${encodeURIComponent(id)}/statistics?period=${period}`,
    {
      signal,
      cache: 'no-store',
      decode(v) {
        if (
          !record(v) ||
          v.device_id !== id ||
          !windowValue(v.window, period) ||
          !metrics(v.history)
        )
          return invalid()
        return v.history
      },
    },
  )
}
