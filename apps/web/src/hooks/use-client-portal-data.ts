'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import type { ClientCard, ClientInvoice, ClientWorkLogEntry } from '@/types/api'

const REFRESH_MS = 10_000

export interface ClientPortalData {
  projects: ClientCard[]
  workLog: ClientWorkLogEntry[]
  invoices: ClientInvoice[]
  loading: boolean
}

/** Shared poll of the client portal endpoints used by every client page. */
export function useClientPortalData(): ClientPortalData {
  const { data: session } = useSession()
  const t = useTranslations('dashboard')
  const [projects, setProjects] = useState<ClientCard[]>([])
  const [workLog, setWorkLog] = useState<ClientWorkLogEntry[]>([])
  const [invoices, setInvoices] = useState<ClientInvoice[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const user = session?.user
        if (!user?.id || !user.organizationId) {
          if (!cancelled) setLoading(false)
          return
        }
        const [cards, log, clientInvoices] = await Promise.all([
          apiClient.getClientCards(),
          apiClient.getClientWorkLog(),
          apiClient.getClientInvoices(),
        ])
        if (cancelled) return
        setProjects(cards)
        setWorkLog(log)
        setInvoices(clientInvoices)
      } catch (error) {
        console.error('[client-portal] Could not load portal data:', error)
        if (!cancelled) toast.error(t('loadFailed'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    if (!session) return
    void load()
    const interval = setInterval(() => { void load() }, REFRESH_MS)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [session, t])

  return { projects, workLog, invoices, loading }
}
