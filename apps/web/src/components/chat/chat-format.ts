import type { Channel, ChatPerson } from '@/types/chat'

/** Time of day in the user's locale, e.g. "14:05" or "2:05 PM". */
export function formatTime(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date)
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** "Today", "Yesterday" (in the locale's own words) or a long date for older days. */
export function formatDayLabel(date: Date, locale: string, now = new Date()): string {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)
  if (isSameDay(date, now)) return capitalize(relative.format(0, 'day'))
  if (isSameDay(date, yesterday)) return capitalize(relative.format(-1, 'day'))
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(date)
}

/** Short stamp for the channel list: the time today, the weekday within a week, otherwise the date. */
export function formatListStamp(date: Date, locale: string, now = new Date()): string {
  if (isSameDay(date, now)) return formatTime(date, locale)
  const days = (now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000)
  if (days < 6) return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date)
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date)
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part.charAt(0).toLocaleUpperCase())
    .join('')
}

interface TitleLabels {
  general: string
  agency: string
}

/** The name a channel is shown with. Direct messages are named after the other person. */
export function channelTitle(
  channel: Channel,
  userId: string,
  people: Map<string, ChatPerson>,
  labels: TitleLabels,
  viewerIsClient: boolean
): string {
  switch (channel.type) {
    case 'general':
      return labels.general
    case 'client':
      return viewerIsClient ? labels.agency : channel.name ?? ''
    case 'board':
      return channel.name ?? ''
    case 'dm': {
      const otherId = channel.memberIds.find(id => id !== userId)
      const person = otherId ? people.get(otherId) : undefined
      if (person) return person.name
      if (channel.lastMessage && channel.lastMessage.senderId === otherId) return channel.lastMessage.senderName
      return otherId ?? ''
    }
  }
}
