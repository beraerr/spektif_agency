'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { CalendarDays, CheckSquare, Loader2, StickyNote, Trash2, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { isCalendarDay } from '@spektif/shared/calendar'
import { MAX_CALENDAR_ITEM_DESCRIPTION_LENGTH, MAX_CALENDAR_ITEM_TITLE_LENGTH } from '@spektif/shared/limits'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useErrorMessage } from '@/hooks/use-error-message'
import { apiClient } from '@/lib/api'
import { canEditCalendarItem } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import { CALENDAR_ITEM_TYPES, type CalendarItem, type CalendarItemType } from '@/types/calendar'

const TYPE_ICONS: Record<CalendarItemType, LucideIcon> = { task: CheckSquare, note: StickyNote, event: CalendarDays }

export interface BoardChoice {
  id: string
  title: string
}

interface CalendarItemDialogProps {
  open: boolean
  onClose: () => void
  /** The item to show or edit; null adds a new one. */
  item: CalendarItem | null
  /** `YYYY-MM-DD` day a new item starts on. */
  day?: string
  /** The boards a new item can go to. An existing item stays on its board. */
  boards: BoardChoice[]
}

/**
 * Add, edit, complete or delete a calendar item. Everyone who can read the board may add one; only the creator,
 * administrators and directors may change or delete it (the backend decides, the dialog just does not offer more).
 * The saved change arrives through the live listeners, so the dialog only closes.
 */
export function CalendarItemDialog({ open, onClose, item, day, boards }: CalendarItemDialogProps) {
  const t = useTranslations('calendar')
  // Keep the last title mode while the dialog closes so a deleted item does not flash "New calendar item".
  const [titleIsExisting, setTitleIsExisting] = useState(item !== null)
  useEffect(() => {
    if (!open) return
    setTitleIsExisting(item !== null)
  }, [open, item])

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose() }}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item || titleIsExisting ? t('editItem') : t('newItem')}</DialogTitle>
        </DialogHeader>
        {/* Mounted only while the dialog is open, so every opening starts from the item (or day) given. */}
        {open && <ItemForm item={item} day={day} boards={boards} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function ItemForm({ item, day, boards, onClose }: Omit<CalendarItemDialogProps, 'open'>) {
  const t = useTranslations('calendar')
  const tCommon = useTranslations('common')
  const errorMessage = useErrorMessage()
  const { data: session } = useSession()

  const [title, setTitle] = useState(item?.title ?? '')
  const [type, setType] = useState<CalendarItemType>(item?.type ?? 'event')
  const [date, setDate] = useState(item?.date ?? day ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [completed, setCompleted] = useState(item?.completed ?? false)
  const [boardId, setBoardId] = useState(item?.boardId ?? boards[0]?.id ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canEdit = item ? canEditCalendarItem(session?.user, item) : true
  const canSave = canEdit && title.trim() !== '' && isCalendarDay(date) && boardId !== '' && !isSaving

  const run = async (action: () => Promise<unknown>, context: string) => {
    setIsSaving(true)
    setError(null)
    try {
      await action()
      onClose()
    } catch (failure) {
      console.error(`[calendar] Could not ${context}:`, failure)
      setError(errorMessage(failure))
      toast.error(t('saveFailed'))
    } finally {
      setIsSaving(false)
    }
  }

  const save = () => {
    const values = { title: title.trim(), description, date, type, completed: type === 'task' && completed }
    return item
      ? run(() => apiClient.updateCalendarItem(item.boardId, item.id, values), `update calendar item ${item.id}`)
      : run(() => apiClient.createCalendarItem({ boardId, ...values }), `create a calendar item on board ${boardId}`)
  }

  const remove = () => {
    if (!item) return Promise.resolve()
    return run(() => apiClient.deleteCalendarItem(item.boardId, item.id), `delete calendar item ${item.id}`)
  }

  return (
    <form
      className="space-y-4"
      onSubmit={event => {
        event.preventDefault()
        if (canSave) void save()
      }}
    >
      {!canEdit && <p className="rounded-inner border border-hairline bg-glass-fill px-3 py-2 text-sm text-foreground-2">{t('readOnlyHint')}</p>}

      <div className="space-y-1">
        <Label>{t('itemType')}</Label>
        <div role="radiogroup" aria-label={t('itemType')} className="flex flex-wrap gap-2">
          {CALENDAR_ITEM_TYPES.map(option => {
            const TypeIcon = TYPE_ICONS[option]
            return (
            <Button
              key={option}
              type="button"
              role="radio"
              aria-checked={type === option}
              size="sm"
              variant={type === option ? 'default' : 'outline'}
              disabled={!canEdit}
              onClick={() => setType(option)}
            >
              <TypeIcon aria-hidden />
              {t(`itemTypes.${option}`)}
            </Button>
            )
          })}
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="calendar-item-title">{t('itemTitle')}</Label>
        <Input
          id="calendar-item-title"
          value={title}
          maxLength={MAX_CALENDAR_ITEM_TITLE_LENGTH}
          placeholder={t('itemTitlePlaceholder')}
          disabled={!canEdit}
          autoFocus={canEdit}
          onChange={event => setTitle(event.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="calendar-item-date">{t('itemDate')}</Label>
          <Input
            id="calendar-item-date"
            type="date"
            value={date}
            disabled={!canEdit}
            onChange={event => setDate(event.target.value)}
          />
        </div>
        {!item && boards.length > 1 && (
          <div className="space-y-1">
            <Label htmlFor="calendar-item-board">{t('itemBoard')}</Label>
            <Select value={boardId} onValueChange={setBoardId}>
              <SelectTrigger id="calendar-item-board"><SelectValue /></SelectTrigger>
              <SelectContent>
                {boards.map(board => <SelectItem key={board.id} value={board.id}>{board.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="space-y-1">
        <Label htmlFor="calendar-item-description">{t('itemDescription')}</Label>
        <Textarea
          id="calendar-item-description"
          value={description}
          rows={3}
          maxLength={MAX_CALENDAR_ITEM_DESCRIPTION_LENGTH}
          placeholder={t('itemDescriptionPlaceholder')}
          disabled={!canEdit}
          onChange={event => setDescription(event.target.value)}
        />
      </div>

      {type === 'task' && (
        <div className="flex items-center gap-2">
          <Checkbox
            id="calendar-item-completed"
            checked={completed}
            disabled={!canEdit}
            onCheckedChange={checked => setCompleted(checked === true)}
          />
          <Label htmlFor="calendar-item-completed">{t('itemCompleted')}</Label>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-brand-error">{error}</p>}

      {confirmingDelete ? (
        <div role="alertdialog" aria-label={t('deleteConfirm')} className="space-y-3 rounded-inner border border-brand-error/40 bg-brand-error/10 p-3">
          <p className="text-sm">{t('deleteConfirm')}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={() => setConfirmingDelete(false)}>
              {tCommon('cancel')}
            </Button>
            <Button type="button" variant="destructive" size="sm" disabled={isSaving} onClick={() => void remove()}>
              {isSaving && <Loader2 className="animate-spin" />}
              {t('delete')}
            </Button>
          </div>
        </div>
      ) : (
        <DialogFooter className={cn('gap-2', item && canEdit && 'sm:justify-between')}>
          {item && canEdit && (
            <Button type="button" variant="ghost" className="text-brand-error hover:text-brand-error" disabled={isSaving} onClick={() => setConfirmingDelete(true)}>
              <Trash2 />
              {t('delete')}
            </Button>
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={isSaving} onClick={onClose}>
              {canEdit ? tCommon('cancel') : tCommon('close')}
            </Button>
            {canEdit && (
              <Button type="submit" disabled={!canSave}>
                {isSaving && <Loader2 className="animate-spin" />}
                {tCommon('save')}
              </Button>
            )}
          </div>
        </DialogFooter>
      )}
    </form>
  )
}
