'use client'

import { useState } from 'react'
import { ImageIcon, MoreVertical, Pencil, Pin, PinOff, Trash2, ExternalLink } from 'lucide-react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { BoardBackgroundDialog } from '@/components/boards/board-background-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useErrorMessage } from '@/hooks/use-error-message'
import type { LiveBoard } from '@/hooks/use-live-boards'
import { apiClient } from '@/lib/api'
import { useRouter } from '@/lib/navigation'
import { boardPath } from '@/lib/routes'

interface BoardTileMenuProps {
  board: LiveBoard
  organizationId: string
  /** Called after a rename, pin or delete so the parent can refresh optimistic UI if needed. */
  onChanged?: () => void
}

/**
 * The ⋯ control of a board tile. Uses a portalled DropdownMenu so the menu never changes the tile's
 * size or position. "Change background" is admin-only.
 */
export function BoardTileMenu({ board, organizationId, onChanged }: BoardTileMenuProps) {
  const t = useTranslations('boards')
  const tBg = useTranslations('boards.background')
  const errorMessage = useErrorMessage()
  const router = useRouter()
  const { data: session } = useSession()
  const isAdmin = session?.user.role === 'admin'

  const [renameOpen, setRenameOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [backgroundOpen, setBackgroundOpen] = useState(false)
  const [title, setTitle] = useState(board.title)
  const [busy, setBusy] = useState(false)

  const openBoard = () => {
    router.push(boardPath(organizationId, board.id))
  }

  const togglePin = async () => {
    setBusy(true)
    try {
      await apiClient.pinBoard(board.id, board.pinned !== true)
      toast.success(board.pinned === true ? t('messages.unpinned') : t('messages.pinned'))
      onChanged?.()
    } catch (error) {
      console.error(`Error pinning board ${board.id}:`, error)
      toast.error(t('messages.pinFailed'))
    } finally {
      setBusy(false)
    }
  }

  const rename = async () => {
    const next = title.trim()
    if (next === '' || next === board.title) {
      setRenameOpen(false)
      return
    }
    setBusy(true)
    try {
      await apiClient.updateBoard(board.id, { title: next })
      toast.success(t('messages.renamed'))
      setRenameOpen(false)
      onChanged?.()
    } catch (error) {
      console.error(`Error renaming board ${board.id}:`, error)
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await apiClient.deleteBoard(board.id)
      toast.success(t('messages.deleted'))
      setDeleteOpen(false)
      onChanged?.()
    } catch (error) {
      console.error(`Error deleting board ${board.id}:`, error)
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('settings.menu')}
            // Stops the tile's full-surface Link overlay from navigating when the ⋯ is clicked.
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            className="relative z-20 inline-flex size-8 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white transition-colors hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MoreVertical className="size-4" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="z-50 w-52 glass-blur" onCloseAutoFocus={(event) => event.preventDefault()}>
          <DropdownMenuItem className="gap-2" onSelect={openBoard}>
            <ExternalLink className="size-4" aria-hidden />
            {t('settings.open')}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="gap-2"
            onSelect={() => {
              setTitle(board.title)
              setRenameOpen(true)
            }}
          >
            <Pencil className="size-4" aria-hidden />
            {t('settings.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" disabled={busy} onSelect={() => void togglePin()}>
            {board.pinned === true ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />}
            {board.pinned === true ? t('settings.unpin') : t('settings.pin')}
          </DropdownMenuItem>
          {isAdmin ? (
            <DropdownMenuItem className="gap-2" onSelect={() => setBackgroundOpen(true)}>
              <ImageIcon className="size-4" aria-hidden />
              {tBg('change')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="gap-2 text-brand-error focus:text-brand-error"
            onSelect={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-4" aria-hidden />
            {t('settings.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('renameDialog.title')}</DialogTitle>
            <DialogDescription>{t('renameDialog.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`rename-${board.id}`}>{t('renameDialog.label')}</Label>
            <Input
              id={`rename-${board.id}`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void rename()
              }}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameOpen(false)} disabled={busy}>{t('renameDialog.cancel')}</Button>
            <Button onClick={() => void rename()} disabled={busy || title.trim() === ''}>{t('renameDialog.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('deleteDialog.title')}</DialogTitle>
            <DialogDescription>{t('deleteDialog.description', { title: board.title })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)} disabled={busy}>{t('deleteDialog.cancel')}</Button>
            <Button variant="destructive" onClick={() => void remove()} disabled={busy}>{t('deleteDialog.confirm')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isAdmin ? (
        <BoardBackgroundDialog
          open={backgroundOpen}
          onOpenChange={setBackgroundOpen}
          boardId={board.id}
          current={board.backgroundUrl}
          onSaved={() => onChanged?.()}
        />
      ) : null}
    </>
  )
}
