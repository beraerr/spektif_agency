'use client'

import { useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import { useNow } from '@/hooks/use-now'
import { dayPeriod } from '@/lib/dashboard-metrics'

/** Time-of-day greeting with today's date; the name is the only gradient text of the panel. */
export function DashboardGreeting({ name, subtitle }: { name: string; subtitle: string }) {
  const t = useTranslations('dashboard')
  const format = useFormat()
  const now = useNow()
  const greetings = {
    morning: 'greetings.morning',
    afternoon: 'greetings.afternoon',
    evening: 'greetings.evening',
    night: 'greetings.night',
  } as const

  return (
    <header>
      <p className="type-eyebrow text-accent-text">{format.fullDate(now)}</p>
      <h2 className="type-h1 mt-2 text-foreground">
        {t.rich(greetings[dayPeriod(now)], {
          name,
          strong: (chunks) => <span className="text-gradient">{chunks}</span>,
        })}
      </h2>
      <p className="type-body mt-2 text-foreground-2">{subtitle}</p>
    </header>
  )
}
