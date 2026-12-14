import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { BoardMemberAvatars } from '@/components/board/board-member-avatars'
import { renderInLocale } from './test-utils'

afterEach(cleanup)

function peopleOf(...entries: Array<[string, string]>) {
  return new Map(entries.map(([id, name]) => [id, { name }]))
}

describe('BoardMemberAvatars overflow', () => {
  it('renders plain +N text when members exceed the limit', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    renderInLocale(
      'en',
      <BoardMemberAvatars
        memberIds={ids}
        people={peopleOf(...ids.map((id): [string, string] => [id, id.toUpperCase()]))}
        loaded
        max={4}
      />
    )
    const overflow = screen.getByLabelText('+2 more members')
    expect(overflow.textContent).toBe('+2')
    expect(overflow.hasAttribute('data-member-overflow')).toBe(true)
    expect(overflow.className).toMatch(/\btype-small\b/)
    expect(overflow.className).toMatch(/\btext-foreground-3\b/)
    expect(overflow.className).not.toMatch(/\brounded-full\b/)
    expect(overflow.className).not.toMatch(/\bbg-/)
    expect(overflow.className).not.toMatch(/\bborder\b/)
    expect(overflow.className).not.toMatch(/\bring-/)
    expect(overflow.className).not.toMatch(/\bshadow/)
  })

  it('renders nothing for overflow when members fit the limit', () => {
    renderInLocale(
      'en',
      <BoardMemberAvatars
        memberIds={['a', 'b']}
        people={peopleOf(['a', 'Ada'], ['b', 'Bea'])}
        loaded
        max={4}
      />
    )
    expect(document.querySelector('[data-member-overflow]')).toBeNull()
    expect(screen.queryByLabelText(/more members/i)).toBeNull()
  })

  it('renders nothing when there are no members', () => {
    const { container } = renderInLocale(
      'en',
      <BoardMemberAvatars memberIds={[]} people={peopleOf()} loaded max={4} />
    )
    expect(container.querySelector('[data-member-avatars]')).toBeNull()
  })
})
