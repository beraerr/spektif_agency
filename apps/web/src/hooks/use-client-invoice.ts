'use client'

import { useCallback, useEffect, useState } from 'react'
import { apiClient } from '@/lib/api'
import type { ClientInvoice } from '@/types/api'

export type ClientInvoiceStatus = 'loading' | 'ready' | 'notFound' | 'error'

export interface ClientInvoiceState {
  status: ClientInvoiceStatus
  invoice: ClientInvoice | null
  /** The error of a failed load, for `useErrorMessage`. */
  error: unknown
  reload: () => void
}

/** One invoice of the signed-in client, found in the client's own invoice list (there is no other way to read one). */
export function useClientInvoice(invoiceId: string): ClientInvoiceState {
  const [state, setState] = useState<Omit<ClientInvoiceState, 'reload'>>({ status: 'loading', invoice: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading', invoice: null, error: null })
    apiClient
      .getClientInvoices()
      .then((invoices) => {
        if (cancelled) return
        const invoice = invoices.find((candidate) => candidate.id === invoiceId) ?? null
        setState({ status: invoice ? 'ready' : 'notFound', invoice, error: null })
      })
      .catch((error: unknown) => {
        console.error(`[invoices] Could not load invoice ${invoiceId}:`, error)
        if (!cancelled) setState({ status: 'error', invoice: null, error })
      })
    return () => {
      cancelled = true
    }
  }, [invoiceId, attempt])

  const reload = useCallback(() => setAttempt((current) => current + 1), [])
  return { ...state, reload }
}
