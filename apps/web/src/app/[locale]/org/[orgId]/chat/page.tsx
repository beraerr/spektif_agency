'use client'

import { Suspense, useEffect } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useLocale, useTranslations } from 'next-intl'
import { ArrowLeft } from 'lucide-react'
import { ChatWorkspace } from '@/components/chat/chat-workspace'
import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { homePath, loginPath } from '@/lib/routes'
import type { Locale } from '@/lib/locales'

/** Staff chat: channel list on the left, conversation on the right. */
export default function ChatPage() {
  const t = useTranslations('chat')
  const locale = useLocale() as Locale
  const router = useRouter()
  const params = useParams<{ orgId: string }>()
  const { data: session, status } = useSession()

  const role = session?.user.role ?? ''
  const isClient = role.toLowerCase().trim() === 'client'
  const ownOrganizationId = session?.user.organizationId

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace(loginPath(locale))
    } else if (status === 'authenticated' && isClient) {
      // Clients have their own "Messages" section in the portal.
      router.replace(homePath(role, locale))
    } else if (status === 'authenticated' && ownOrganizationId && params.orgId !== ownOrganizationId) {
      router.replace(`/${locale}/org/${ownOrganizationId}/chat`)
    }
  }, [status, isClient, role, locale, router, ownOrganizationId, params.orgId])

  if (status !== 'authenticated' || isClient || params.orgId !== ownOrganizationId) {
    return null
  }

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex items-center justify-between border-b border-border bg-card px-4 py-3">
        <div className="flex items-center gap-3">
          <Link href={homePath(role, locale)} aria-label={t('title')} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-lg font-semibold">{t('title')}</h1>
            <p className="text-xs text-muted-foreground">{t('description')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeSwitcher />
        </div>
      </header>
      <main className="min-h-0 flex-1">
        <Suspense fallback={null}>
          <ChatWorkspace variant="staff" />
        </Suspense>
      </main>
    </div>
  )
}
