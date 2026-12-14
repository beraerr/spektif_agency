'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { PersonAvatar } from '@/components/brand/person-avatar'
import type { PeopleById } from '@/hooks/use-staff-names'
import { cn } from '@/lib/utils'

const DEFAULT_MAX = 4
/** Unresolvable ids are reported once per page load, however many cards show them. */
const reportedIds = new Set<string>()

interface BoardMemberAvatarsProps {
  memberIds: string[]
  people: PeopleById
  /** False while the names are still being loaded: nothing is reported as unknown yet. */
  loaded: boolean
  /** How many avatar circles to show before the plain "+N" overflow. */
  max?: number
  size?: 'xs' | 'sm'
  /** Extra classes on each avatar (e.g. ring on the board header pill). */
  avatarClassName?: string
  className?: string
}

/** Initials of the first board members, and plain "+n" text for the rest. */
export function BoardMemberAvatars({
  memberIds,
  people,
  loaded,
  max = DEFAULT_MAX,
  size = 'sm',
  avatarClassName,
  className,
}: BoardMemberAvatarsProps) {
  const t = useTranslations('boards')
  const overflow = Math.max(0, memberIds.length - max)

  useEffect(() => {
    if (!loaded) return
    for (const id of memberIds.slice(0, max)) {
      if (people.has(id) || reportedIds.has(id)) continue
      reportedIds.add(id)
      console.error(`[board-members] User ${id} is a board member but is not in the staff list (deleted user?)`)
    }
  }, [memberIds, people, loaded, max])

  if (memberIds.length === 0) return null

  return (
    <div className={cn('flex items-center', className)} data-member-avatars>
      <div className="flex -space-x-2">
        {memberIds.slice(0, max).map(id => {
          const person = people.get(id)
          if (!person && !loaded) {
            return (
              <span
                key={id}
                className={cn(size === 'xs' ? 'size-6' : 'size-7', 'rounded-full bg-glass-hover')}
                aria-hidden
              />
            )
          }
          return (
            <PersonAvatar
              key={id}
              id={id}
              name={person?.name ?? '?'}
              title={person?.name ?? t('unknownMember')}
              size={size}
              className={avatarClassName}
            />
          )
        })}
      </div>
      {overflow > 0 ? (
        <span
          className="ml-1.5 type-small font-medium tabular-nums text-foreground-3"
          title={t('moreMembers', { count: overflow })}
          aria-label={t('moreMembers', { count: overflow })}
          data-member-overflow
        >
          +{overflow}
        </span>
      ) : null}
    </div>
  )
}
