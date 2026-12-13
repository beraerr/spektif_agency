import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { NOTIFICATION_TYPES } from '@spektif/shared/notifications'
import { NotificationItem } from '@/components/notifications/notification-item'
import { formatBadge, MAX_BADGE_COUNT, notificationHref } from '@/lib/notifications'
import type { AppNotification, NotificationType } from '@/types/notification'
import { renderInLocale, TURKISH_ONLY_LETTERS, type TestLocale } from './test-utils'

vi.mock('@/lib/firebase', () => ({ db: {}, auth: {} }))

afterEach(cleanup)

function notification(type: NotificationType, overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 'n-1',
    type,
    organizationId: 'org-1',
    boardId: 'board-1',
    boardTitle: 'Spring campaign',
    cardId: 'card-1',
    cardTitle: 'Launch video',
    actorName: type === 'deadline_tomorrow' ? null : 'Alex Morgan',
    commentPreview: null,
    createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    readAt: null,
    ...overrides,
  }
}

const SENTENCES: Record<TestLocale, Record<NotificationType, string>> = {
  en: {
    card_member_added: 'Alex Morgan added you to Launch video',
    comment_mention: 'Alex Morgan mentioned you on Launch video',
    card_comment: 'Alex Morgan commented on Launch video',
    client_comment: 'Alex Morgan commented on Launch video',
    deadline_tomorrow: 'Launch video is due tomorrow',
  },
  pl: {
    card_member_added: 'Alex Morgan: dodano Cię do karty Launch video',
    comment_mention: 'Alex Morgan: wspomniano o Tobie w karcie Launch video',
    card_comment: 'Alex Morgan: nowy komentarz w karcie Launch video',
    client_comment: 'Alex Morgan skomentował(a) kartę Launch video',
    deadline_tomorrow: 'Termin karty Launch video mija jutro',
  },
  tr: {
    card_member_added: 'Alex Morgan sizi Launch video kartına ekledi',
    comment_mention: 'Alex Morgan sizden Launch video kartında bahsetti',
    card_comment: 'Alex Morgan Launch video kartına yorum yaptı',
    client_comment: 'Alex Morgan, Launch video kartına yorum yaptı',
    deadline_tomorrow: 'Launch video kartının son tarihi yarın',
  },
}

describe('NotificationItem sentences', () => {
  for (const locale of ['en', 'pl'] as const) {
    for (const type of NOTIFICATION_TYPES) {
      it(`renders ${type} in ${locale}`, () => {
        renderInLocale(locale, <NotificationItem notification={notification(type)} />)
        expect(screen.getByText(SENTENCES[locale][type])).toBeTruthy()
        expect(document.body.textContent ?? '').not.toMatch(TURKISH_ONLY_LETTERS)
      })
    }
  }

  it('renders the Turkish sentences too', () => {
    for (const type of NOTIFICATION_TYPES) {
      renderInLocale('tr', <NotificationItem notification={notification(type)} />)
      expect(screen.getByText(SENTENCES.tr[type])).toBeTruthy()
      cleanup()
    }
  })

  it('shows the comment preview, the board and the age, and marks unread ones', () => {
    renderInLocale('en', <NotificationItem notification={notification('card_comment', { commentPreview: 'Looks good to me' })} />)
    expect(screen.getByText('Looks good to me')).toBeTruthy()
    expect(screen.getByText(/Spring campaign · 2 hours ago/)).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Unread' })).toBeTruthy()
  })

  it('shows the age in the language of the user', () => {
    renderInLocale('pl', <NotificationItem notification={notification('card_comment')} />)
    expect(screen.getByText(/Spring campaign · 2 godziny temu/)).toBeTruthy()
  })

  it('shows a read notification without the unread marker', () => {
    renderInLocale('en', <NotificationItem notification={notification('card_comment', { readAt: new Date() })} />)
    expect(screen.queryByRole('img', { name: 'Unread' })).toBeNull()
  })
})

describe('notification helpers', () => {
  it('caps the badge at 9+', () => {
    expect(MAX_BADGE_COUNT).toBe(9)
    expect(formatBadge(1)).toBe('1')
    expect(formatBadge(9)).toBe('9')
    expect(formatBadge(10)).toBe('9+')
    expect(formatBadge(250)).toBe('9+')
  })

  it('links to the card on its board', () => {
    expect(notificationHref({ organizationId: 'org-1', boardId: 'board-1', cardId: 'card 1' }))
      .toBe('/org/org-1/board/board-1?card=card%201')
  })
})
