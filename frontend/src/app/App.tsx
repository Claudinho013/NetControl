import { Ipam } from '@/features/ipam/Ipam'
import { Snmp } from '@/features/snmp/Snmp'
import { Discovery } from '@/features/discovery/Discovery'
import { Account, Auth } from '@/features/auth/Auth'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/app/query'
import { Shell } from '@/components/layout/Shell'
import { DeviceDetails } from '@/features/devices/DeviceDetails'
import { Devices } from '@/features/devices/Devices'
import { Dashboard } from '@/features/dashboard/Dashboard'
import { NotFound, Placeholder } from '@/pages/Placeholder'

import { lazy, Suspense } from 'react'
import { Skeleton } from '@/components/ui/display'
import { modules, moduleAvailable } from './navigation'

const Topology = lazy(() => import('@/features/topology/Topology'))

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Auth>
        <BrowserRouter>
          <Routes>
            <Route element={<Shell />}>
              <Route path="account" element={<Account />} />
              <Route index element={<Dashboard />} />
              <Route
                path="topology"
                element={
                  <Suspense fallback={<Skeleton label="Loading map" />}>
                    <Topology />
                  </Suspense>
                }
              />
              <Route path="discovery" element={<Discovery />} />
              <Route path="monitoring" element={<Snmp />} />
              <Route path="ipam" element={<Ipam />} />
              <Route path="devices" element={<Devices />} />
              {modules
                .filter((m) => !moduleAvailable(m.to))
                .map((m) => (
                  <Route
                    key={m.to}
                    path={m.to}
                    element={<Placeholder title={m.title} />}
                  />
                ))}
              <Route path="devices/:deviceId" element={<DeviceDetails />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </Auth>
    </QueryClientProvider>
  )
}
