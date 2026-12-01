'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { initialsOf } from '@/lib/people'
import type { PeopleById } from '@/hooks/use-staff-names'

const MAX_AVATARS = 4
/** Unresolvable ids are reported once per page load, however many cards show them. */
const reportedIds = new Set<string>()

interface BoardMemberAvatarsProps {
  memberIds: string[]
  people: PeopleById
  /** False while the names are still being loaded: nothing is reported as unknown yet. */
  loaded: boolean
  className?: string
}

/** Initials of the first board members (the name as tooltip), and "+n" for the rest. */
export function BoardMemberAvatars({ memberIds, people, loaded, className = 'border-gray-300 bg-blue-500 text-white' }: BoardMemberAvatarsProps) {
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
        return (
          <div
            key={id}
            title={person?.name ?? (loaded ? t('unknownMember') : undefined)}
            className={`w-8 h-8 rounded-full border-2 flex items-center justify-center font-medium text-xs shadow-sm ${
              person || !loaded ? className : 'border-gray-300 bg-gray-200 text-gray-500'
            }`}
          >
            {person ? initialsOf(person.name) : loaded ? '?' : ''}
          </div>
        )
      })}
      {memberIds.length > MAX_AVATARS && (
        <div className="w-8 h-8 rounded-full border-2 border-white bg-white/30 backdrop-blur-sm flex items-center justify-center text-gray-600 font-medium text-xs">
          +{memberIds.length - MAX_AVATARS}
        </div>
      )}
    </div>
  )
}
