'use client'

import { useId, useMemo } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { GlassCard } from '@/components/ui/glass-card'
import { useFormat } from '@/hooks/use-format'
import { useMotionPreference } from '@/hooks/use-motion-preference'
import { hasChartData, type ChartPoint } from '@/lib/accounting-chart'
import type { Period } from '@/lib/accounting'
import type { Currency } from '@/types/board'

interface IncomeExpenseChartProps {
  points: ChartPoint[]
  period: Period
  currency: Currency
}

const AXIS_TICK = { fill: 'hsl(var(--foreground-3))', fontSize: 12 }

/** Paid income against expenses over the selected period, in the base currency. Built from the loaded entries. */
export function IncomeExpenseChart({ points, period, currency }: IncomeExpenseChartProps) {
  const t = useTranslations('accounting.chart')
  const locale = useLocale()
  const format = useFormat()
  const { reduced } = useMotionPreference()
  const id = useId().replace(/:/g, '')

  const tickLabel = useMemo(() => {
    if (period.kind === 'month') return (date: Date) => String(date.getDate())
    const options: Intl.DateTimeFormatOptions = period.kind === 'year' ? { month: 'short' } : { month: 'short', year: '2-digit' }
    const formatter = new Intl.DateTimeFormat(locale, options)
    return (date: Date) => formatter.format(date)
  }, [locale, period.kind])

  const data = useMemo(
    () => points.map(point => ({
      label: tickLabel(point.start),
      full: period.kind === 'month' ? format.dayMonthLong(point.start) : format.monthYear(point.start),
      income: point.income,
      expenses: point.expenses
    })),
    [points, period.kind, tickLabel, format]
  )

  const money = (value: number) => format.currency(value, currency)
  const incomeName = t('income')
  const expensesName = t('expenses')

  return (
    <GlassCard variant="raised" className="p-5" data-testid="income-expense-chart">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="type-title text-foreground">{t('title')}</h2>
        <div className="flex items-center gap-4 text-xs text-foreground-2">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: 'var(--gradient-brand)' }} />
            {incomeName}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: 'var(--gradient-warm)' }} />
            {expensesName}
          </span>
        </div>
      </div>
      {hasChartData(points) ? (
        <div className="h-64" role="img" aria-label={t('ariaLabel', { currency })}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={`${id}-income`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--brand-from)" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="var(--brand-to)" stopOpacity={0} />
                </linearGradient>
                <linearGradient id={`${id}-expenses`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--warm-from)" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="var(--warm-to)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--hairline)" />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} tickFormatter={(value: number) => format.number(value)} />
              <Tooltip
                formatter={(value: number, name: string) => [money(value), name]}
                labelFormatter={(_label, payload) => payload[0]?.payload.full ?? ''}
                contentStyle={{
                  background: 'hsl(var(--background))',
                  border: '1px solid var(--hairline)',
                  borderRadius: 12,
                  color: 'hsl(var(--foreground))'
                }}
              />
              <Area
                type="monotone"
                dataKey="income"
                name={incomeName}
                stroke="var(--brand-to)"
                strokeWidth={2}
                fill={`url(#${id}-income)`}
                isAnimationActive={!reduced}
                animationDuration={900}
              />
              <Area
                type="monotone"
                dataKey="expenses"
                name={expensesName}
                stroke="var(--warm-from)"
                strokeWidth={2}
                fill={`url(#${id}-expenses)`}
                isAnimationActive={!reduced}
                animationDuration={900}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="py-10 text-center text-sm text-foreground-3">{t('empty')}</p>
      )}
    </GlassCard>
  )
}
