import { ApiError, request } from '@/lib/http'

interface Health {
  status: 'healthy'
  service: string
}

export function fetchHealth(signal: AbortSignal) {
  return request<Health>('/health', {
    signal,
    cache: 'no-store',
    decode(value) {
      if (
        !value ||
        typeof value !== 'object' ||
        !('status' in value) ||
        value.status !== 'healthy' ||
        !('service' in value) ||
        typeof value.service !== 'string'
      ) {
        throw new ApiError('Unexpected response from the health endpoint.')
      }
      return { status: value.status, service: value.service }
    },
  })
}
