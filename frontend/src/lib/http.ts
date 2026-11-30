export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
  }
}

const base = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export async function request<T>(
  path: string,
  options: RequestInit & { decode: (body: unknown) => T; timeoutMs?: number },
): Promise<T> {
  const { decode, signal, timeoutMs = 8000, ...init } = options
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  headers.set('X-NetControl-Request', '1')
  try {
    const response = await fetch(base + path, {
      ...init,
      headers,
      signal: combined,
    })
    if (!response.ok)
      throw new ApiError(
        `Request failed (HTTP ${response.status}).`,
        response.status,
      )
    const raw =
      response.status === 204 || response.status === 205
        ? ''
        : await response.text()
    let value: unknown
    if (raw) {
      try {
        value = JSON.parse(raw)
      } catch {
        throw new ApiError('The API returned an invalid response.')
      }
    }
    return decode(value)
  } catch (error) {
    if (signal?.aborted) throw signal.reason
    if (timeout.aborted) throw new ApiError('The API request timed out.')
    if (error instanceof ApiError) throw error
    throw new ApiError('Unable to reach the API.')
  }
}
