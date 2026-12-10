'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { apiClient } from '@/lib/api'
import type { Channel, ChatPerson } from '@/types/chat'

interface ManageMembersDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  channel: Channel
  /** All staff members of the organization. */
  staff: ChatPerson[]
  /** Administrators always stay in the channel and cannot be removed. */
  administratorIds: Set<string>
}

/** Admin only: choose which staff members belong to a client channel. */
export function ManageMembersDialog({ open, onOpenChange, channel, staff, administratorIds }: ManageMembersDialogProps) {
  const t = useTranslations('chat')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) setSelected(new Set(channel.memberIds))
  }, [open, channel.memberIds])

  const toggle = (id: string, checked: boolean) => {
    setSelected(current => {
      const next = new Set(current)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const save = async () => {
    if (!channel.clientId) return
    setSaving(true)
    try {
      const staffIds = staff.filter(person => selected.has(person.id) && !administratorIds.has(person.id)).map(person => person.id)
      await apiClient.updateClientChannelMembers(channel.clientId, staffIds)
      toast.success(t('membersSaved'))
      onOpenChange(false)
    } catch (error) {
      console.error(`[chat] Could not update the members of ${channel.id}:`, error)
      toast.error(t('membersSaveFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('manageMembersTitle')}</DialogTitle>
          <DialogDescription>{t('manageMembersDescription')}</DialogDescription>
        </DialogHeader>
        <ul className="max-h-80 overflow-y-auto">
          {staff.map(person => {
            const isAdministrator = administratorIds.has(person.id)
            return (
              <li key={person.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-inner px-2 py-2 text-sm hover:bg-glass-hover">
                  <Checkbox
                    checked={isAdministrator || selected.has(person.id)}
                    disabled={isAdministrator}
                    onCheckedChange={checked => toggle(person.id, checked === true)}
                  />
                  {person.name}
                </label>
              </li>
            )
          })}
        </ul>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
          <Button onClick={() => void save()} disabled={saving}>{t('saveMembers')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
