import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/app/query'
import { Shell } from '@/components/layout/Shell'
import { Dashboard } from '@/features/dashboard/Dashboard'
import { NotFound, Placeholder } from '@/pages/Placeholder'

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route
              path="devices"
              element={<Placeholder title="Dispositivos" />}
            />
            <Route
              path="devices/:deviceId"
              element={<Placeholder title="Detalhes do dispositivo" details />}
            />
            <Route
              path="monitoring"
              element={<Placeholder title="Monitoramento" />}
            />
            <Route
              path="settings"
              element={<Placeholder title="Configurações" />}
            />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
