import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { CardData } from '@/components/board/draggable-card'
import { useCardModal } from '@/hooks/use-card-modal'

// The URL of the page: `router.replace` changes it, `useSearchParams` reads it.
const url = vi.hoisted(() => ({ search: '', replace: undefined as unknown as (href: string) => void }))
const toastInfo = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(url.search) }))
vi.mock('@/lib/navigation', () => ({
  usePathname: () => '/org/org-1/board/board-1',
  useRouter: () => ({ replace: (href: string) => url.replace(href) }),
}))
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('sonner', () => ({ toast: { info: toastInfo, success: vi.fn(), error: vi.fn() } }))

const card = (id: string) => ({ id, title: id }) as unknown as CardData
const CARDS = [card('card-a'), card('card-b')]
// The cards of the live board; a test removes one to simulate an archive.
const board = { cards: CARDS }
const actions = { updateCard: vi.fn(), archiveCard: vi.fn(), deleteCard: vi.fn() }

function setup(initialSearch: string, status: 'loading' | 'ready' = 'ready') {
  url.search = initialSearch
  const replaced: string[] = []
  let rerenderPage = () => {}
  url.replace = href => {
    replaced.push(href)
    url.search = href.includes('?') ? href.slice(href.indexOf('?') + 1) : ''
    rerenderPage()
  }
  board.cards = CARDS
  const hook = renderHook(() => useCardModal({ cards: board.cards, status, ...actions }))
  rerenderPage = () => hook.rerender()
  return { ...hook, replaced }
}

beforeEach(() => {
  toastInfo.mockClear()
})
afterEach(cleanup)

describe('useCardModal: the URL is the open card', () => {
  it('opens the card named in ?card= without touching the URL', () => {
    const { result, replaced } = setup('card=card-a')
    expect(result.current.selectedCard?.id).toBe('card-a')
    expect(replaced).toEqual([])
  })

  it('opens a card by click with router.replace and keeps the other parameters', () => {
    const { result, replaced } = setup('view=compact')
    act(() => result.current.openCard('card-b'))
    expect(replaced).toEqual(['/org/org-1/board/board-1?view=compact&card=card-b'])
    expect(result.current.selectedCard?.id).toBe('card-b')
  })

  it('removes only the card parameter when it is closed', () => {
    const { result, replaced } = setup('view=compact&card=card-a')
    act(() => result.current.closeCard())
    expect(replaced).toEqual(['/org/org-1/board/board-1?view=compact'])
    expect(result.current.selectedCard).toBeNull()
  })

  it('leaves no query string behind when the card was the only parameter', () => {
    const { result, replaced } = setup('card=card-a')
    act(() => result.current.closeCard())
    expect(replaced).toEqual(['/org/org-1/board/board-1'])
  })

  it('reopens the same card when its link is visited again after closing', () => {
    const { result, rerender } = setup('card=card-a')
    act(() => result.current.closeCard())
    expect(result.current.selectedCard).toBeNull()
    url.search = 'card=card-a' // the same notification clicked again
    rerender()
    expect(result.current.selectedCard?.id).toBe('card-a')
  })

  it('shows "unavailable" once and drops the parameter for a card that is not on the board', () => {
    const { result, replaced } = setup('view=compact&card=gone')
    expect(result.current.selectedCard).toBeNull()
    expect(toastInfo).toHaveBeenCalledTimes(1)
    expect(toastInfo).toHaveBeenCalledWith('board.messages.cardNotFoundOrNoAccess')
    expect(replaced).toEqual(['/org/org-1/board/board-1?view=compact'])
  })

  it('waits for the board before judging the card', () => {
    const { replaced } = setup('card=card-a', 'loading')
    expect(toastInfo).not.toHaveBeenCalled()
    expect(replaced).toEqual([])
  })

  it('does not report a card this user archived, but reports one somebody else removed', async () => {
    actions.archiveCard.mockResolvedValue(undefined)
    const mine = setup('card=card-a')
    await act(() => mine.result.current.archiveSelected(CARDS[0]))
    board.cards = [CARDS[1]]
    mine.rerender()
    expect(mine.replaced).toEqual(['/org/org-1/board/board-1'])
    expect(toastInfo).not.toHaveBeenCalled()

    const theirs = setup('card=card-b')
    board.cards = [CARDS[0]]
    theirs.rerender()
    expect(toastInfo).toHaveBeenCalledTimes(1)
    expect(toastInfo).toHaveBeenCalledWith('board.messages.cardRemovedWhileOpen')
    expect(theirs.replaced).toEqual(['/org/org-1/board/board-1'])
  })
})
