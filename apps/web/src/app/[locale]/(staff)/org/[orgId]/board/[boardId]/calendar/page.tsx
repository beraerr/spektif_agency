'use client'

import { useEffect } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@/lib/navigation'

/**
 * Board calendar URL kept for old links/notifications: forwards to the organization calendar
 * with this board preselected (`?board=`).
 */
export default function BoardCalendarRedirectPage() {
  const router = useRouter()
  const { orgId, boardId } = useParams<{ orgId: string; boardId: string }>()

  useEffect(() => {
    router.replace(`/org/${orgId}/calendar?board=${encodeURIComponent(boardId)}`)
  }, [router, orgId, boardId])

  return null
}
