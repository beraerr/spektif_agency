'use client'

import { Suspense, useEffect } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@/lib/navigation'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { ChatWorkspace } from '@/components/chat/chat-workspace'
import { PageHeader } from '@/components/shell/page-header'
import { homePath, loginPath } from '@/lib/routes'

/** Staff chat: channel list on the left, conversation on the right. */
export default function ChatPage() {
  const t = useTranslations('chat')
  const router = useRouter()
  const params = useParams<{ orgId: string }>()
  const { data: session, status } = useSession()

  const role = session?.user.role ?? ''
  const isClient = role.toLowerCase().trim() === 'client'
  const ownOrganizationId = session?.user.organizationId

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace(loginPath())
    } else if (status === 'authenticated' && isClient) {
      // Clients have their own "Messages" section in the portal.
      router.replace(homePath(role))
    } else if (status === 'authenticated' && ownOrganizationId && params.orgId !== ownOrganizationId) {
      router.replace(`/org/${ownOrganizationId}/chat`)
    }
  }, [status, isClient, role, router, ownOrganizationId, params.orgId])

  if (status !== 'authenticated' || isClient || params.orgId !== ownOrganizationId) {
    return null
  }

  return (
    <div className="flex h-full flex-col px-4 pb-4 pt-2 sm:px-6">
      <PageHeader title={t('title')} />
      <main className="glass-card min-h-0 flex-1 overflow-hidden">
        <Suspense fallback={null}>
          <ChatWorkspace variant="staff" />
        </Suspense>
      </main>
    </div>
  )
}
