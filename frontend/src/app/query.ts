import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/http'

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        gcTime: 300_000,
        retry: (failures, error) =>
          failures < 1 &&
          !(error instanceof ApiError && error.status && error.status < 500),
      },
      mutations: { retry: false },
    },
  })

export const queryClient = createQueryClient()
