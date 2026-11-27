export const periods = ['1h', '24h', '7d', '30d'] as const
export type Period = (typeof periods)[number]
export type Interval = '5m' | '15m' | '1h' | '1d'
export const intervals: Record<Period, Interval> = {
  '1h': '5m',
  '24h': '1h',
  '7d': '1h',
  '30d': '1d',
}
export const deviceTypes = [
  'router',
  'switch',
  'firewall',
  'server',
  'workstation',
  'access_point',
  'printer',
  'iot',
  'other',
] as const
export type DeviceType = (typeof deviceTypes)[number]
export interface Window {
  period: Period
  start: string
  end: string
}
export interface Metrics {
  checks: number
  online: number
  offline: number
  unknown: number
  availability_pct: number | null
  latency_avg_ms: number | null
  packet_loss_pct: number | null
}
export interface Inventory {
  devices: number
  online: number
  offline: number
  unknown: number
  monitoring_enabled: number
  monitoring_disabled: number
  never_checked: number
}
export interface Overview {
  window: Window
  generated_at: string
  inventory: Inventory
  history: Metrics
}
export interface Point extends Metrics {
  timestamp: string
}
export interface Timeseries {
  window: Window
  interval: Interval
  points: Point[]
}
export interface TypeCount {
  device_type: DeviceType
  count: number
}
