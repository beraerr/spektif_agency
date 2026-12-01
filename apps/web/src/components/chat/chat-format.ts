import type { Channel, ChatPerson } from '@/types/chat'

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
