import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/app/query'
import { Shell } from '@/components/layout/Shell'
import { Devices } from '@/features/devices/Devices'
import { Dashboard } from '@/features/dashboard/Dashboard'
import { NotFound, Placeholder } from '@/pages/Placeholder'

import { modules } from './navigation'

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="devices" element={<Devices />} />
            {modules
              .filter((m) => m.to !== '/' && m.to !== '/devices')
              .map((m) => (
                <Route
                  key={m.to}
                  path={m.to}
                  element={<Placeholder title={m.title} />}
                />
              ))}
            <Route
              path="devices/:deviceId"
              element={<Placeholder title="Device details" details />}
            />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
