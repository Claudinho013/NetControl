import { createContext, useContext } from 'react'

export const RoleContext = createContext('viewer')

export function usePermissions() {
  const role = useContext(RoleContext)
  return {
    canOperate: role === 'administrator' || role === 'operator',
    canDelete: role === 'administrator',
  }
}
