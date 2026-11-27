import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import { AlertCircle, LoaderCircle, SquareDashed } from 'lucide-react'

export function Card({
  className = '',
  ...props
}: ComponentPropsWithoutRef<'section'>) {
  return <section className={`panel ${className}`} {...props} />
}
export function Badge({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return <span className={`badge ${className}`}>{children}</span>
}
export type Status = 'online' | 'offline' | 'warning' | 'unknown'
export function StatusBadge({
  status,
  children,
}: {
  status: Status
  children?: ReactNode
}) {
  return (
    <Badge className={'status ' + status}>
      <i aria-hidden="true" />
      {children ?? status}
    </Badge>
  )
}
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="page-intro">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  )
}
export function MetricCard({
  label,
  value,
  icon,
}: {
  label: string
  value: ReactNode
  icon: ReactNode
}) {
  return (
    <div className="metric">
      <dt>
        {icon}
        {label}
      </dt>
      <dd>{value}</dd>
    </div>
  )
}
export function EmptyState({
  title,
  children,
}: {
  title: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <SquareDashed aria-hidden="true" />
      <h2>{title}</h2>
      {children}
    </div>
  )
}
export function LoadingState({ children }: { children: ReactNode }) {
  return (
    <span className="state-msg" role="status">
      <LoaderCircle size={17} className="spin" aria-hidden="true" />
      {children}
    </span>
  )
}
export function ErrorState({ children }: { children: ReactNode }) {
  return (
    <span className="state-msg" role="alert">
      <AlertCircle size={17} aria-hidden="true" />
      {children}
    </span>
  )
}
export function Skeleton({ label }: { label: string }) {
  return (
    <span className="skeleton">
      <span className="sr-only">{label}</span>
    </span>
  )
}
