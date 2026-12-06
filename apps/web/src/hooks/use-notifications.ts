'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { onSnapshot } from 'firebase/firestore'
import { parseDocuments } from '@/lib/board-realtime'
import { trackFirestoreListener } from '@/lib/chat'
import { markAllNotificationsRead, markNotificationRead, notificationsQuery, parseNotification, unreadNotificationsQuery } from '@/lib/notifications'
import type { AppNotification } from '@/types/notification'

export type NotificationsStatus = 'loading' | 'ready' | 'error'

export interface Notifications {
  status: NotificationsStatus
  /** Newest first. */
  notifications: AppNotification[]
  /** Unread notifications of any age, up to one more than the badge shows (see `formatBadge`). */
  unreadCount: number
  markRead: (notificationId: string) => Promise<void>
  markAllRead: () => Promise<void>
}

/** The signed-in user's notifications, live. One Firestore listener, closed on unmount. */
export function useNotifications(): Notifications {
  const { data: session } = useSession()
  const userId = session?.user.id
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [listStatus, setListStatus] = useState<NotificationsStatus>('loading')
  const [unreadCount, setUnreadCount] = useState(0)
  const [unreadStatus, setUnreadStatus] = useState<NotificationsStatus>('loading')

  useEffect(() => {
    if (!userId) return
    setListStatus('loading')
    return trackFirestoreListener('notifications', onSnapshot(
      notificationsQuery(userId),
      snapshot => {
        setNotifications(parseDocuments(snapshot.docs, parseNotification))
        setListStatus('ready')
      },
      listenError => {
        console.error('[notifications] Listener failed:', listenError)
        setListStatus('error')
      }
    ))
  }, [userId])

  // The badge has its own query: the newest notifications may all be read while older ones are not.
  useEffect(() => {
    if (!userId) return
    setUnreadStatus('loading')
    return trackFirestoreListener('notifications-unread', onSnapshot(
      unreadNotificationsQuery(userId),
      snapshot => {
        setUnreadCount(snapshot.size)
        setUnreadStatus('ready')
      },
      listenError => {
        console.error('[notifications] Unread listener failed:', listenError)
        setUnreadStatus('error')
      }
    ))
  }, [userId])

  const status: NotificationsStatus =
    listStatus === 'error' || unreadStatus === 'error' ? 'error'
      : listStatus === 'ready' && unreadStatus === 'ready' ? 'ready' : 'loading'

  const markRead = useCallback(async (notificationId: string) => {
    if (!userId) return
    await markNotificationRead(userId, notificationId)
  }, [userId])

  const markAllRead = useCallback(async () => {
    if (!userId) return
    await markAllNotificationsRead(userId)
  }, [userId])

  return { status, notifications, unreadCount, markRead, markAllRead }
}
