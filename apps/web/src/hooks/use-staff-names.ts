'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import { apiClient } from '@/lib/api'

/** People by user id: the name to show for a board member. */
export type PeopleById = ReadonlyMap<string, { name: string }>

const NO_PEOPLE: PeopleById = new Map()

/**
 * Names of the organization's staff, for showing board members. Every staff role may call
 * `getEmployees` (non-admins get the public fields only).
 */
export function useStaffNames(): { people: PeopleById; loaded: boolean } {
  const { data: session } = useSession()
  const userId = session?.user?.id
  const t = useTranslations('boards')
  const [people, setPeople] = useState<PeopleById>(NO_PEOPLE)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    apiClient.getEmployees()
      .then(staff => {
        if (cancelled) return
        setPeople(new Map(staff.map(member => [member.id, { name: [member.name, member.surname].filter(Boolean).join(' ') }])))
        setLoaded(true)
      })
      .catch(error => {
        console.error('[board-members] Could not load the staff names:', error)
        if (!cancelled) toast.error(t('membersLoadFailed'))
      })
    return () => { cancelled = true }
  }, [userId, t])

  return { people, loaded }
}
