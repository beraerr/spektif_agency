'use client'

import { useEffect } from 'react'
import { useParams } from 'next/navigation'
import { boardChannelId } from '@/lib/chat'
import { useRouter } from '@/lib/navigation'

/**
 * Board chat URL kept for old links/notifications: forwards to org chat with the board channel selected.
 */
export default function BoardChatRedirectPage() {
  const router = useRouter()
  const { orgId, boardId } = useParams<{ orgId: string; boardId: string }>()

  useEffect(() => {
    router.replace(`/org/${orgId}/chat?channel=${encodeURIComponent(boardChannelId(boardId))}`)
  }, [router, orgId, boardId])

  return null
}
