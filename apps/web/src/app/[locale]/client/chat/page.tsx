'use client'

import { Suspense, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { ChatWorkspace } from '@/components/chat/chat-workspace'
import { PageHeader } from '@/components/shell/page-header'
import { loginPath } from '@/lib/routes'
import { useRouter } from '@/lib/navigation'

export default function ClientChatPage() {
  const { status } = useSession()
  const router = useRouter()
  const tChat = useTranslations('chat')
  const tCommon = useTranslations('common')

  useEffect(() => {
    if (status === 'unauthenticated') router.push(loginPath())
  }, [status, router])

  if (status === 'loading') {
    return <p role="status" className="type-small p-8 text-center text-foreground-3">{tCommon('loading')}</p>
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-6xl flex-col space-y-4 px-3 pb-4 pt-2 sm:px-6">
      <PageHeader title={tChat('portalTitle')} />
      <p className="type-small text-foreground-3">{tChat('portalDescription')}</p>
      <div className="min-h-0 flex-1 overflow-hidden rounded-card border border-glass-ring bg-glass-fill text-foreground shadow-brand">
        <Suspense fallback={null}>
          <ChatWorkspace variant="client" />
        </Suspense>
      </div>
    </div>
  )
}
