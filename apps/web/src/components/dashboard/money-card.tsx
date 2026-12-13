'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { TrendingUp } from 'lucide-react'
import { motion } from 'motion/react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { GlassCard } from '@/components/ui/glass-card'
import { useFormat } from '@/hooks/use-format'
import { apiClient } from '@/lib/api'
import { currentPeriod, summarize } from '@/lib/accounting'
import type { Currency } from '@/types/board'

type Totals = { baseCurrency: Currency; incomeCents: number; expenseCents: number }
type State = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; totals: Totals }

/**
 * Income against expenses of the current month, from the accounting data (administrators and accountants only;
 * the caller decides who sees it). Only the base currency is shown: the app never converts between currencies.
 */
export function MoneyCard({ organizationId }: { organizationId: string }) {
  const t = useTranslations('dashboard.money')
  const format = useFormat()
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState({ kind: 'loading' })
    Promise.all([apiClient.getAccountingEntries(organizationId), apiClient.getPayroll(organizationId)])
      .then(([entries, payroll]) => {
        if (cancelled) return
        const now = new Date()
        const summary = summarize(entries.entries, payroll.employees, currentPeriod(now), now)
        const base = entries.baseCurrency
        setState({
          kind: 'ready',
          totals: {
            baseCurrency: base,
            incomeCents: summary.incomePaid[base] ?? 0,
            expenseCents: summary.expenses[base] ?? 0,
          },
        })
      })
      .catch((error: unknown) => {
        console.error('[dashboard] Could not load the accounting summary:', error)
        if (!cancelled) setState({ kind: 'failed' })
      })
    return () => { cancelled = true }
  }, [organizationId, attempt])

  const retry = useCallback(() => setAttempt((value) => value + 1), [])
  const share = useMemo(() => {
    if (state.kind !== 'ready') return 0
    const total = state.totals.incomeCents + state.totals.expenseCents
    return total === 0 ? 0 : (state.totals.incomeCents / total) * 100
  }, [state])

  return (
    <GlassCard variant="raised" className="p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="type-eyebrow text-foreground-3">{t('label')}</p>
        <span aria-hidden className="inline-flex size-8 items-center justify-center rounded-inner bg-gradient-brand text-primary-foreground shadow-layered">
          <TrendingUp className="size-4" />
        </span>
      </div>

      {state.kind === 'loading' ? (
        <p role="status" className="type-small mt-4 text-foreground-3">{t('loading')}</p>
      ) : null}

      {state.kind === 'failed' ? (
        <div className="mt-4 flex items-center justify-between gap-3">
          <p role="alert" className="type-small text-foreground-2">{t('loadFailed')}</p>
          <Button variant="outline" size="sm" onClick={retry}>{t('retry')}</Button>
        </div>
      ) : null}

      {state.kind === 'ready' ? (
        <div className="mt-3">
          <div className="flex flex-col gap-3">
            <div>
              <p className="type-stat text-foreground">
                {format.currency((state.totals.incomeCents - state.totals.expenseCents) / 100, state.totals.baseCurrency)}
              </p>
              <p className="type-small mt-1.5 text-foreground-3">{t('net')}</p>
            </div>
            <dl className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-x-8 sm:gap-y-2">
              <div>
                <dt className="type-small text-foreground-3">{t('income')}</dt>
                <dd className="font-ui whitespace-nowrap text-sm font-semibold tabular-nums text-foreground">
                  {format.currency(state.totals.incomeCents / 100, state.totals.baseCurrency)}
                </dd>
              </div>
              <div>
                <dt className="type-small text-foreground-3">{t('expenses')}</dt>
                <dd className="font-ui whitespace-nowrap text-sm font-semibold tabular-nums text-foreground">
                  {format.currency(state.totals.expenseCents / 100, state.totals.baseCurrency)}
                </dd>
              </div>
            </dl>
          </div>
          <div
            role="img"
            aria-label={t('splitLabel', { percent: Math.round(share) })}
            className="mt-4 flex h-2 overflow-hidden rounded-full bg-glass-hover"
          >
            <motion.div
              className="h-full bg-gradient-brand"
              initial={{ width: 0 }}
              animate={{ width: `${share}%` }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            />
            <div className="h-full flex-1 bg-gradient-warm" />
          </div>
        </div>
      ) : null}
    </GlassCard>
  )
}
