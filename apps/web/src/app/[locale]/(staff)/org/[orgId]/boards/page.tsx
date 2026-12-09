'use client'

import { useParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { BoardsGrid } from '@/components/dashboard/boards-grid'
import { BoardsManager } from '@/components/boards/boards-manager'
import { PageHeader } from '@/components/shell/page-header'

/**
 * The boards of the workspace. Administrators manage them here (create, cover, members, pin, delete); other staff
 * see the boards they may read.
 */
export default function BoardsPage() {
  const params = useParams<{ orgId: string }>()
  const t = useTranslations('boards')
  const tShell = useTranslations('shell')
  const { data: session } = useSession()

  if (!session) return null
  const isAdmin = session.user.role.toLowerCase().trim() === 'admin'

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-2 sm:px-6">
      <PageHeader title={tShell('nav.boards')} />
      {isAdmin && session.user.organizationId === params.orgId ? (
        <BoardsManager session={session} />
      ) : (
        <BoardsGrid title={t('workspaceTitle')} canPin={false} emptyDescription={t('empty.description')} />
      )}
    </div>
  )
}
