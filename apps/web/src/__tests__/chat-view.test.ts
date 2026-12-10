import { describe, expect, it } from 'vitest'
import { chatPaneClasses, chatScreenFor } from '@/lib/chat-view'

describe('chat mobile view switching', () => {
  it('shows the channel list until a channel is chosen', () => {
    expect(chatScreenFor(null)).toBe('list')
    expect(chatScreenFor('general')).toBe('conversation')
  })

  it('shows one pane on a phone and both from md up', () => {
    expect(chatPaneClasses('list')).toEqual({ list: 'flex', conversation: 'hidden md:flex' })
    expect(chatPaneClasses('conversation')).toEqual({ list: 'hidden md:flex', conversation: 'flex' })
  })

  it('goes back to the list when the channel is cleared', () => {
    expect(chatPaneClasses(chatScreenFor('board-1')).conversation).toBe('flex')
    expect(chatPaneClasses(chatScreenFor(null)).conversation).toBe('hidden md:flex')
  })
})
