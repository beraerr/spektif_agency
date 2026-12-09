'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { PersonAvatar } from '@/components/brand/person-avatar'
import type { PeopleById } from '@/hooks/use-staff-names'

const MAX_AVATARS = 4
/** Unresolvable ids are reported once per page load, however many cards show them. */
const reportedIds = new Set<string>()

interface BoardMemberAvatarsProps {
  memberIds: string[]
  people: PeopleById
  /** False while the names are still being loaded: nothing is reported as unknown yet. */
  loaded: boolean
}

/** Gradient-ringed initials of the first board members (the name as tooltip), and "+n" for the rest. */
export function BoardMemberAvatars({ memberIds, people, loaded }: BoardMemberAvatarsProps) {
  const t = useTranslations('boards')

  useEffect(() => {
    if (!loaded) return
    for (const id of memberIds.slice(0, MAX_AVATARS)) {
      if (people.has(id) || reportedIds.has(id)) continue
      reportedIds.add(id)
      console.error(`[board-members] User ${id} is a board member but is not in the staff list (deleted user?)`)
    }
  }, [memberIds, people, loaded])

  return (
    <div className="flex -space-x-2">
      {memberIds.slice(0, MAX_AVATARS).map(id => {
        const person = people.get(id)
        if (!person && !loaded) {
          return <span key={id} className="size-7 rounded-full bg-glass-hover" aria-hidden />
        }
        return (
          <PersonAvatar
            key={id}
            id={id}
            name={person?.name ?? '?'}
            title={person?.name ?? t('unknownMember')}
            size="sm"
          />
        )
      })}
      {memberIds.length > MAX_AVATARS && (
        <span className="inline-flex size-7 items-center justify-center rounded-full border border-hairline bg-glass-fill font-ui text-[0.6875rem] font-semibold text-foreground-2 backdrop-blur-sm">
          +{memberIds.length - MAX_AVATARS}
        </span>
      )}
    </div>
  )
}
