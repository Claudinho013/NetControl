import { Construction, LayoutDashboard } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

export function Placeholder({
  title,
  details = false,
}: {
  title: string
  details?: boolean
}) {
  const { deviceId } = useParams()
  return (
    <>
      <h1>{title}</h1>
      <section className="panel placeholder">
        <Construction size={30} />
        <h2>Página em preparação</h2>
        {details && (
          <p>
            Dispositivo <code>{deviceId}</code>
          </p>
        )}
        <Link to="/">Voltar ao dashboard</Link>
      </section>
    </>
  )
}

export function NotFound() {
  return (
    <>
      <h1>Página não encontrada</h1>
      <section className="panel placeholder">
        <LayoutDashboard />
        <p>Este endereço não existe no console.</p>
        <Link to="/">Voltar ao dashboard</Link>
      </section>
    </>
  )
}
