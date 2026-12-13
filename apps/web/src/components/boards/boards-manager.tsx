'use client'

import type { Session } from 'next-auth'
import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Folder, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { BoardTileMenu } from '@/components/boards/board-tile-menu'
import { BoardTile } from '@/components/dashboard/board-tile'
import { Button } from '@/components/ui/button'
import { useLiveBoards } from '@/contexts/live-boards-context'
import { useErrorMessage } from '@/hooks/use-error-message'
import { useNow } from '@/hooks/use-now'
import { usePeople } from '@/hooks/use-people'
import { apiClient } from '@/lib/api'

/** The boards page: create a board and manage each tile through its ⋯ menu (portalled, never grows the tile). */
export function BoardsManager({ session }: { session: Session }) {
  const now = useNow()
  const t = useTranslations()
  const errorMessage = useErrorMessage()
  const organizationId: string | undefined = session.user?.organizationId
  const { boards, status, retry } = useLiveBoards()
  const [isCreating, setIsCreating] = useState(false)
  const { employees, clients, loading: loadingMembers } = usePeople({ enabled: Boolean(organizationId) })
  const people = useMemo(
    () => new Map([
      ...employees.map((emp): [string, { name: string }] => [emp.id, { name: `${emp.name} ${emp.surname || ''}`.trim() }]),
      ...clients.map((client): [string, { name: string }] => [client.id, { name: client.name || client.company || '' }]),
    ]),
    [employees, clients]
  )
  const membersLoaded = !loadingMembers

  const handleCreateBoard = async () => {
    try {
      setIsCreating(true)
      if (!session.user?.id || !organizationId) {
        console.error('Cannot create board: session has no user or organization')
        toast.error(t('boards.messages.createFailed'))
        return
      }

      const newBoard = await apiClient.createBoard({
        title: t('boards.defaultTitle'),
        description: t('boards.defaultDescription'),
        color: '#4ADE80',
      })

      try {
        await apiClient.createList({ boardId: newBoard.id, title: t('boards.defaultLists.todo') })
        await apiClient.createList({ boardId: newBoard.id, title: t('boards.defaultLists.inProgress') })
        await apiClient.createList({ boardId: newBoard.id, title: t('boards.defaultLists.done') })
      } catch (listError) {
        console.error(`Error creating default lists of board ${newBoard.id}:`, listError)
      }

      toast.success(t('boards.messages.created'))
    } catch (error) {
      console.error('Board creation error:', error)
      toast.error(errorMessage(error))
    } finally {
      setIsCreating(false)
    }
  }

  if (status === 'loading') {
    return <p role="status" className="type-small py-10 text-center text-foreground-3">{t('boards.loading')}</p>
  }
  if (status === 'no-access') {
    return <p className="type-small py-10 text-center text-foreground-3">{t('boards.noAccess')}</p>
  }
  if (status === 'error') {
    return (
      <div className="py-10 text-center">
        <p role="alert" className="type-small mb-3 text-foreground-2">{t('boards.messages.loadFailed')}</p>
        <Button variant="outline" size="sm" onClick={retry}>{t('boards.retry')}</Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="type-h2 text-foreground">{t('boards.workspaceTitle')}</h2>
          <p className="type-small text-foreground-3">{t('boards.templatesDescription')}</p>
        </div>
        <Button onClick={() => void handleCreateBoard()} disabled={isCreating}>
          {isCreating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Folder className="size-4" aria-hidden />}
          {t('boards.newBoard')}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {boards.map((board) => (
          <BoardTile
            key={board.id}
            board={board}
            organizationId={String(organizationId)}
            people={people}
            peopleLoaded={membersLoaded}
            now={now}
            cornerAction={
              organizationId ? (
                <BoardTileMenu board={board} organizationId={organizationId} />
              ) : null
            }
          />
        ))}

        {boards.length === 0 && (
          <div className="col-span-full flex flex-col items-center justify-center py-12 text-center">
            <Folder className="mb-4 size-12 text-muted-foreground" aria-hidden />
            <h3 className="mb-2 text-lg font-medium">{t('boards.empty.title')}</h3>
            <p className="mb-4 text-muted-foreground">{t('boards.empty.description')}</p>
            <Button onClick={() => void handleCreateBoard()} disabled={isCreating}>
              {isCreating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Folder className="size-4" aria-hidden />}
              {t('boards.createBoard')}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
