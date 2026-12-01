import { createContext, useContext } from 'react'

export type User = { username: string; role: string; active?: boolean }
export const SessionContext = createContext<{
  user: User
  logout: () => Promise<void>
} | null>(null)

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('Session required')
  return session
}
