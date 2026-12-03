'use client'

import { Bell, Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useNotifications } from '@/hooks/use-notifications'
import { useRouter } from '@/lib/navigation'
import { formatBadge, notificationHref } from '@/lib/notifications'
import type { AppNotification } from '@/types/notification'
import { NotificationItem } from './notification-item'

/** The bell of the staff header: unread count and the latest notifications, live. */
export function NotificationBell() {
  const t = useTranslations('notifications')
  const router = useRouter()
  const { status, notifications, unreadCount, markRead, markAllRead } = useNotifications()

  const open = async (notification: AppNotification) => {
    router.push(notificationHref(notification))
    if (notification.readAt !== null) return
    try {
      await markRead(notification.id)
    } catch (error) {
      console.error(`[notifications] Could not mark ${notification.id} as read:`, error)
      toast.error(t('markReadFailed'))
    }
  }

  const readAll = async () => {
    try {
      await markAllRead()
    } catch (error) {
      console.error('[notifications] Could not mark all notifications as read:', error)
      toast.error(t('markAllReadFailed'))
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="relative" aria-label={t('bellLabel', { count: unreadCount })}>
          <Bell className="h-[1.2rem] w-[1.2rem]" />
          {unreadCount > 0 && (
            <span className="absolute -right-1.5 -top-1.5 min-w-[18px] rounded-full bg-primary px-1 text-center text-[11px] font-semibold leading-[18px] text-primary-foreground">
              {formatBadge(unreadCount)}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-96 max-w-[calc(100vw-2rem)]">
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <DropdownMenuLabel className="p-0">{t('title')}</DropdownMenuLabel>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={unreadCount === 0}
            onClick={readAll}
          >
            {t('markAllRead')}
          </Button>
        </div>
        <DropdownMenuSeparator />
        <div className="max-h-[28rem] overflow-y-auto">
          {status === 'loading' && (
            <div className="flex items-center justify-center gap-2 px-3 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> {t('loading')}
            </div>
          )}
          {status === 'error' && (
            <p role="alert" className="px-3 py-6 text-center text-sm text-destructive">{t('loadFailed')}</p>
          )}
          {status === 'ready' && notifications.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
          )}
          {status === 'ready' && notifications.map(notification => (
            <DropdownMenuItem key={notification.id} className="cursor-pointer items-start px-3 py-2" onSelect={() => open(notification)}>
              <NotificationItem notification={notification} />
            </DropdownMenuItem>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
