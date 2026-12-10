/** The two screens of the staff chat on a phone; from `md` up both are shown side by side. */
export type ChatScreen = 'list' | 'conversation'

/** The channel list until a channel is chosen (`?channel=` in the URL), then the conversation. */
export function chatScreenFor(explicitChannelId: string | null): ChatScreen {
  return explicitChannelId ? 'conversation' : 'list'
}

/** Classes of the two panes for the current phone screen; `md:flex` keeps both visible on larger screens. */
export function chatPaneClasses(screen: ChatScreen): { list: string; conversation: string } {
  return {
    list: screen === 'list' ? 'flex' : 'hidden md:flex',
    conversation: screen === 'conversation' ? 'flex' : 'hidden md:flex',
  }
}
