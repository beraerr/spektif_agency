import type { LiveBoard } from '@/hooks/use-live-boards'

export interface PaletteBoard {
  id: string
  title: string
}

export interface PaletteCard {
  id: string
  title: string
  boardId: string
  boardTitle: string
}

/** The boards the palette offers: exactly the boards the live listeners deliver (the ones the user may read). */
export function paletteBoards(boards: readonly LiveBoard[]): PaletteBoard[] {
  return boards.map((board) => ({ id: board.id, title: board.title }))
}

/**
 * Cards whose title contains `query` (case-insensitive), among the cards of the boards the user can already
 * see. No backend search: this reads the data the dashboard already holds. Archived cards are not offered.
 */
export function paletteCards(boards: readonly LiveBoard[], query: string, limit: number): PaletteCard[] {
  const needle = query.trim().toLocaleLowerCase()
  if (needle === '') return []
  const matches: PaletteCard[] = []
  for (const board of boards) {
    for (const list of board.lists) {
      for (const card of list.cards) {
        if (card.archived || !card.title.toLocaleLowerCase().includes(needle)) continue
        matches.push({ id: card.id, title: card.title, boardId: board.id, boardTitle: board.title })
        if (matches.length >= limit) return matches
      }
    }
  }
  return matches
}

export function matchesQuery(text: string, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase()
  return needle === '' || text.toLocaleLowerCase().includes(needle)
}
