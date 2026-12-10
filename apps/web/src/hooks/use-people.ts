'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import { ApiError, apiClient, type ClientSummary, type StaffSummary } from '@/lib/api'

export interface UsePeopleOptions {
  /**
   * When false, skip `getClients` (e.g. chat only needs staff).
   * Defaults to true. If the caller may not load clients, the hook keeps
   * `clients` empty and surfaces the failure only when the role should have access.
   */
  includeClients?: boolean
  /** When false, the fetch does not start (e.g. wait for auth). Defaults to true once signed in. */
  enabled?: boolean
  /**
   * Already translated toast text shown when the fetch fails. Defaults to `boards.membersLoadFailed`.
   * Pass `false` to let the caller show its own message from `error`.
   */
  errorToast?: string | false
}

export interface UsePeopleResult {
  employees: StaffSummary[]
  clients: ClientSummary[]
  loading: boolean
  error: Error | null
  reload: () => Promise<void>
}

/**
 * Typed staff and client lists for member pickers, the board page and chat.
 * Built on `getEmployees` / `getClients` — does not widen backend permissions.
 */
export function usePeople(options: UsePeopleOptions = {}): UsePeopleResult {
  const includeClients = options.includeClients !== false
  const { data: session, status } = useSession()
  const enabled = options.enabled !== false && status === 'authenticated' && Boolean(session?.user?.id)
  const t = useTranslations('boards')
  const errorToast = options.errorToast === undefined ? t('membersLoadFailed') : options.errorToast
  const [employees, setEmployees] = useState<StaffSummary[]>([])
  const [clients, setClients] = useState<ClientSummary[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<Error | null>(null)

  const load = useCallback(async () => {
    if (!enabled) {
      setEmployees([])
      setClients([])
      setLoading(false)
      setError(null)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const staff = await apiClient.getEmployees()
      setEmployees(staff)

      if (!includeClients) {
        setClients([])
        return
      }

      try {
        setClients(await apiClient.getClients())
      } catch (clientsError) {
        // Staff may call getClients today; if that changes, keep the staff list and leave clients empty.
        if (clientsError instanceof ApiError && (clientsError.status === 403 || clientsError.status === 401)) {
          console.warn('[people] getClients refused; continuing without clients:', clientsError)
          setClients([])
          return
        }
        throw clientsError
      }
    } catch (failure) {
      console.error('[people] Could not load people:', failure)
      setError(failure instanceof Error ? failure : new Error(String(failure)))
      setEmployees([])
      setClients([])
      if (errorToast !== false) toast.error(errorToast)
    } finally {
      setLoading(false)
    }
  }, [enabled, includeClients, errorToast])

  useEffect(() => {
    void load()
  }, [load])

  return { employees, clients, loading, error, reload: load }
}
