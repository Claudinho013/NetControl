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
  options: RequestInit & { decode: (body: unknown) => T },
): Promise<T> {
  const { decode, signal, ...init } = options
  const timeout = AbortSignal.timeout(8000)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  try {
    const response = await fetch(base + path, {
      ...init,
      headers,
      signal: combined,
    })
    if (!response.ok)
      throw new ApiError(
        `Falha na requisição (HTTP ${response.status}).`,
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
        throw new ApiError('A API retornou uma resposta inválida.')
      }
    }
    return decode(value)
  } catch (error) {
    if (signal?.aborted) throw signal.reason
    if (timeout.aborted) throw new ApiError('A API não respondeu a tempo.')
    if (error instanceof ApiError) throw error
    throw new ApiError('Não foi possível acessar a API.')
  }
}
