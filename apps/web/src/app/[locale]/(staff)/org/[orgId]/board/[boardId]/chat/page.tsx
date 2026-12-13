'use client'

import { Suspense, useEffect } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { BoardViewTabs } from '@/components/board/board-view-tabs'
import { ChatWorkspace } from '@/components/chat/chat-workspace'
import { PageHeader } from '@/components/shell/page-header'
import { useLiveBoards } from '@/contexts/live-boards-context'
import { boardChannelId } from '@/lib/chat'
import { useRouter } from '@/lib/navigation'
import { boardPath } from '@/lib/routes'

function BoardChatWorkspace({ orgId, boardId }: { orgId: string; boardId: string }) {
  const searchParams = useSearchParams()
  const router = useRouter()

  useEffect(() => {
    if (searchParams.get('channel')) return
    router.replace(`${boardPath(orgId, boardId)}/chat?channel=${encodeURIComponent(boardChannelId(boardId))}`)
  }, [searchParams, router, orgId, boardId])

  return <ChatWorkspace variant="staff" />
}

/** The board's chat view stays under the board layout so header tabs stay mounted. */
export default function BoardChatPage() {
  const { boardId, orgId } = useParams<{ boardId: string; orgId: string }>()
  const tBoard = useTranslations('board')
  const tShell = useTranslations('shell')
  const { boards } = useLiveBoards()
  const board = boards.find((candidate) => candidate.id === boardId)

  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-2 sm:px-6">
      <PageHeader
        title={board?.title || tBoard('untitled')}
        breadcrumbs={[{ label: tShell('nav.boards'), href: `/org/${orgId}/boards` }]}
        titleAddon={<BoardViewTabs />}
      />
      <div className="glass-card min-h-0 flex-1 overflow-hidden">
        <Suspense fallback={null}>
          <BoardChatWorkspace orgId={orgId} boardId={boardId} />
        </Suspense>
      </div>
    </div>
  )
}
