import {
  Activity,
  Blocks,
  Workflow,
  FileChartColumn,
  LayoutDashboard,
  Network,
  Radar,
  Server,
  Settings2,
  ShieldCheck,
  Waypoints,
} from 'lucide-react'

export const groups = ['Workspace', 'Operations', 'System'] as const
export const modules = [
  { to: '/', title: 'Overview', group: 'Workspace', icon: LayoutDashboard },
  { to: '/discovery', title: 'Discovery', group: 'Workspace', icon: Radar },
  { to: '/devices', title: 'Devices', group: 'Workspace', icon: Server },
  {
    to: '/monitoring',
    title: 'Monitoring',
    group: 'Workspace',
    icon: Activity,
  },
  { to: '/topology', title: 'Topology', group: 'Workspace', icon: Waypoints },
  { to: '/ipam', title: 'IPAM', group: 'Workspace', icon: Network },
  {
    to: '/security',
    title: 'Security',
    group: 'Operations',
    icon: ShieldCheck,
  },
  { to: '/alerts', title: 'Alerts', group: 'Operations', icon: Radar },
  {
    to: '/automation',
    title: 'Automation',
    group: 'Operations',
    icon: Workflow,
  },
  {
    to: '/reports',
    title: 'Reports',
    group: 'Operations',
    icon: FileChartColumn,
  },
  { to: '/settings', title: 'Settings', group: 'System', icon: Settings2 },
] as const
export const BrandIcon = Blocks

export const moduleAvailable = (path: string) =>
  ['/', '/devices', '/discovery', '/topology', '/monitoring', '/ipam'].includes(
    path,
  )
