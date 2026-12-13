'use client'

import { AtSign, CalendarClock, MessageSquare, UserPlus, type LucideIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import type { AppNotification, NotificationType } from '@/types/notification'

const ICONS: Record<NotificationType, LucideIcon> = {
  card_member_added: UserPlus,
  comment_mention: AtSign,
  card_comment: MessageSquare,
  client_comment: MessageSquare,
  deadline_tomorrow: CalendarClock,
}

/** One notification of the bell: icon, sentence, comment preview, board, age. The parent makes it clickable. */
export function NotificationItem({ notification }: { notification: AppNotification }) {
  const t = useTranslations('notifications')
  const format = useFormat()
  const Icon = ICONS[notification.type]
  const unread = notification.readAt === null

  return (
    <div className="flex w-full items-start gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className={`text-sm ${unread ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
          {t(`types.${notification.type}`, { actor: notification.actorName ?? '', card: notification.cardTitle })}
        </p>
        {notification.commentPreview && (
          <p className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground">{notification.commentPreview}</p>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">
          {notification.boardTitle} · {format.relative(notification.createdAt)}
        </p>
      </div>
      {unread && (
        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" role="img" aria-label={t('unread')} />
      )}
    </div>
  )
}
