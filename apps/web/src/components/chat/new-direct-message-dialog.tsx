'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { apiClient } from '@/lib/api'
import type { ChatPerson } from '@/types/chat'
import { initialsOf } from './chat-format'

interface NewDirectMessageDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Staff members that can be written to (the caller is not part of the list). */
  people: ChatPerson[]
  onOpened: (channelId: string) => void
}

export function NewDirectMessageDialog({ open, onOpenChange, people, onOpened }: NewDirectMessageDialogProps) {
  const t = useTranslations('chat')
  const [busyId, setBusyId] = useState<string | null>(null)

  const start = async (person: ChatPerson) => {
    setBusyId(person.id)
    try {
      const { id } = await apiClient.createDirectChannel(person.id)
      onOpenChange(false)
      onOpened(id)
    } catch (error) {
      console.error(`[chat] Could not open a direct message with ${person.id}:`, error)
      toast.error(t('directFailed'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('newDirectMessageTitle')}</DialogTitle>
          <DialogDescription>{t('newDirectMessageDescription')}</DialogDescription>
        </DialogHeader>
        {people.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noOtherStaff')}</p>
        ) : (
          <ul className="max-h-80 overflow-y-auto">
            {people.map(person => (
              <li key={person.id}>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void start(person)}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                    {initialsOf(person.name)}
                  </span>
                  {person.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
