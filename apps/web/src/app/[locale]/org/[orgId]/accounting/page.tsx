'use client'

import { useParams } from 'next/navigation'
import { Link } from '@/lib/navigation'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { ArrowLeft } from 'lucide-react'
import { AccountingSection } from '@/components/accounting/accounting-section'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { canAccessAccounting } from '@/lib/permissions'
import { NotificationBell } from '@/components/notifications/notification-bell'

export default function AccountingPage() {
  const params = useParams()
  const orgId = params.orgId as string
  const t = useTranslations('accounting')
  const { data: session, status } = useSession()

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  // The backend refuses everyone else as well; this only avoids showing an empty page.
  const allowed = canAccessAccounting(session?.user) && session?.user?.organizationId === orgId

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard"
              className="text-muted-foreground hover:text-foreground"
              aria-label={t('back')}
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-2xl font-bold">{t('title')}</h1>
              <p className="text-sm text-muted-foreground">{t('description')}</p>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <NotificationBell />
            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </div>
      </header>

      <main className="p-6">
        {allowed ? (
          <AccountingSection organizationId={orgId} />
        ) : (
          <p role="alert" className="py-16 text-center text-sm text-red-600">{t('forbidden')}</p>
        )}
      </main>
    </div>
  )
}
