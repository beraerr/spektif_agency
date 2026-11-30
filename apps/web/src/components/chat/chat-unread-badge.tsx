'use client'

import { useTranslations } from 'next-intl'
import { useChatChannels } from '@/hooks/use-chat-channels'
import { formatUnread } from '@/lib/chat'

/** Total unread messages of the signed-in user ("99+" at most). Renders nothing when everything is read. */
export function ChatUnreadBadge({ className = '' }: { className?: string }) {
  const t = useTranslations('chat')
  const { totalUnread } = useChatChannels()
  if (totalUnread === 0) return null
  return (
    <span
      className={`min-w-[20px] rounded-full bg-primary px-1.5 text-center text-[11px] font-semibold text-primary-foreground ${className}`}
      aria-label={t('unreadMessages', { count: totalUnread })}
    >
      {formatUnread(totalUnread)}
    </span>
  )
}
