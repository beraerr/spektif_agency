'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { boardChannelId } from '@/lib/chat'

/** The board's conversation lives in the organization chat; this route only forwards to it. */
export default function BoardChatPage() {
  const router = useRouter()
  const locale = useLocale()
  const { orgId, boardId } = useParams<{ orgId: string; boardId: string }>()

  useEffect(() => {
    router.replace(`/${locale}/org/${orgId}/chat?channel=${encodeURIComponent(boardChannelId(boardId))}`)
  }, [router, locale, orgId, boardId])

  return null
}
