'use client'

import { useEffect } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@/lib/navigation'
import { boardChannelId } from '@/lib/chat'

/** The board's conversation lives in the organization chat; this route only forwards to it. */
export default function BoardChatPage() {
  const router = useRouter()
  const { orgId, boardId } = useParams<{ orgId: string; boardId: string }>()

  useEffect(() => {
    router.replace(`/org/${orgId}/chat?channel=${encodeURIComponent(boardChannelId(boardId))}`)
  }, [router, orgId, boardId])

  return null
}
