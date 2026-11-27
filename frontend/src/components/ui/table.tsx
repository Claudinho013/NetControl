import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from './controls'

export function Table({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <table className="table">
      <caption className="sr-only">{label}</caption>
      {children}
    </table>
  )
}

export function Pagination({
  page,
  pages,
  onChange,
}: {
  page: number
  pages: number
  onChange: (page: number) => void
}) {
  return (
    <nav className="pagination" aria-label="Table pagination">
      <span aria-live="polite">
        Page {page} of {pages}
      </span>
      <IconButton
        label="Previous page"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft size={16} />
      </IconButton>
      <IconButton
        label="Next page"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight size={16} />
      </IconButton>
    </nav>
  )
}
