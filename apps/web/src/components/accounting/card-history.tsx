'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useLocale, useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { apiClient } from '@/lib/api'
import type { AccountingEntry } from '@/types/api'

interface CardHistoryProps {
  organizationId: string
}

type LoadError = 'forbidden' | 'failed'

/** Lists the accounting entries created from cards that carry the "accounting" scope. */
export function CardHistory({ organizationId }: CardHistoryProps) {
  const { data: session } = useSession()
  const locale = useLocale()
  const t = useTranslations('accounting.cardHistory')
  const [entries, setEntries] = useState<AccountingEntry[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<LoadError | null>(null)

  const loadEntries = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      setEntries(await apiClient.getAccountingEntries(organizationId))
    } catch (err) {
      console.error(`Failed to load accounting entries of organization ${organizationId}:`, err)
      const status = (err as { response?: { status?: number } }).response?.status
      setError(status === 403 ? 'forbidden' : 'failed')
    } finally {
      setIsLoading(false)
    }
  }, [organizationId])

  useEffect(() => {
    if (session?.user?.id) loadEntries()
  }, [session?.user?.id, loadEntries])

  const formatAmount = (entry: AccountingEntry) => {
    if (entry.amount === null) return '—'
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: entry.currency ?? 'EUR'
    }).format(entry.amount)
  }

  return (
    <Card className="card-shadow mt-6">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="w-4 h-4 animate-spin mr-2" />
            <span className="text-sm text-muted-foreground">{t('loading')}</span>
          </div>
        ) : error ? (
          <div role="alert" className="space-y-3 py-4 text-center">
            <p className="text-sm text-red-600">{t(error === 'forbidden' ? 'forbidden' : 'loadFailed')}</p>
            {error === 'failed' && (
              <Button variant="outline" size="sm" onClick={loadEntries}>{t('retry')}</Button>
            )}
          </div>
        ) : entries.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">{t('date')}</th>
                  <th className="py-2 pr-4 font-medium">{t('entryTitle')}</th>
                  <th className="py-2 pr-4 text-right font-medium">{t('amount')}</th>
                  <th className="py-2 font-medium">{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map(entry => (
                  <tr key={entry.id} className="border-b last:border-0">
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString(locale) : '—'}
                    </td>
                    <td className="py-2 pr-4">
                      {entry.status === 'active' ? (
                        <Link
                          href={`/${locale}/org/${organizationId}/board/${entry.boardId}?card=${entry.cardId}`}
                          className="underline hover:opacity-80"
                        >
                          {entry.title}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">{entry.title}</span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-right whitespace-nowrap">{formatAmount(entry)}</td>
                    <td className="py-2">
                      <Badge
                        variant={entry.status === 'active' ? 'default' : 'secondary'}
                      >
                        {t(entry.status === 'active' ? 'statusActive' : 'statusRemoved')}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
