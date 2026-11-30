'use client'

import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { useSession } from 'next-auth/react'
import { Loader2 } from 'lucide-react'
import { useDeadlines, formatDeadline, getDeadlineUrgency } from '@/hooks/use-deadlines'

interface UpcomingDeadlinesProps {
  /** Maximum number of rows to show */
  limit?: number
  /** "dark" is used on the slate employee dashboard */
  tone?: 'light' | 'dark'
}

const urgencyStyles = {
  red: { bg: 'bg-red-50 dark:bg-red-950', text: 'text-red-600' },
  orange: { bg: 'bg-orange-50 dark:bg-orange-950', text: 'text-orange-600' },
  yellow: { bg: 'bg-yellow-50 dark:bg-yellow-950', text: 'text-yellow-600' },
  green: { bg: 'bg-green-50 dark:bg-green-950', text: 'text-green-600' },
}

export function UpcomingDeadlines({ limit = 5, tone = 'light' }: UpcomingDeadlinesProps) {
  const t = useTranslations('dashboard')
  const locale = useLocale()
  const { data: session } = useSession()
  const { deadlines, loading, error } = useDeadlines()
  const organizationId = session?.user?.organizationId

  const mutedText = tone === 'dark' ? 'text-slate-400' : 'text-muted-foreground'

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    )
  }

  if (error) {
    return (
      <div className={`text-center py-8 ${mutedText}`}>
        <p className="text-sm text-red-500">{t('deadlinesError')}</p>
      </div>
    )
  }

  if (deadlines.length === 0) {
    return (
      <div className={`text-center py-8 ${mutedText}`}>
        <p className="text-sm">{t('noUpcomingDeadlines')}</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {deadlines.slice(0, limit).map((deadline) => {
        const urgency = urgencyStyles[getDeadlineUrgency(deadline.dueDate)]
        return (
          <Link
            key={deadline.cardId}
            href={`/${locale}/org/${organizationId}/board/${deadline.boardId}?card=${deadline.cardId}`}
            className={`flex items-center justify-between p-3 ${urgency.bg} rounded-lg hover:opacity-80 transition-opacity`}
          >
            <div>
              <p className="text-sm font-medium">{deadline.title}</p>
              <p className={`text-xs ${mutedText}`}>
                {deadline.boardTitle} · {deadline.listTitle}
              </p>
            </div>
            <p className={`text-sm font-medium ${urgency.text}`}>{formatDeadline(deadline.dueDate)}</p>
          </Link>
        )
      })}
    </div>
  )
}
