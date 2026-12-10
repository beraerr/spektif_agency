'use client'

import { useEffect, useMemo, useState } from 'react'
import { CornerDownLeft, FileText } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList
} from '@/components/ui/command'
import { useLiveBoards } from '@/contexts/live-boards-context'
import { matchesQuery, paletteBoards, paletteCards } from '@/lib/command-palette'
import { useRouter } from '@/lib/navigation'
import { navItemsFor, type NavId } from '@/lib/nav'
import { gradientOf, paletteFor } from '@/lib/palette'
import { boardPath } from '@/lib/routes'

const MAX_CARD_RESULTS = 8

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  role: string
  organizationId: string
}

/**
 * Jump to a page, a board or a card. Everything comes from data the dashboard already holds: the pages the
 * user's role has, and the boards (and their cards) the live listeners deliver. There is no backend search.
 */
export function CommandPalette({ open, onOpenChange, role, organizationId }: CommandPaletteProps) {
  const t = useTranslations('shell')
  const router = useRouter()
  const { boards } = useLiveBoards({ withContent: open })
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  const pages = navItemsFor({ role, organizationId })
  const pageLabels: Record<NavId, string> = {
    dashboard: t('nav.dashboard'),
    boards: t('nav.boards'),
    calendar: t('nav.calendar'),
    chat: t('nav.chat'),
    accounting: t('nav.accounting'),
    employees: t('nav.employees'),
    clients: t('nav.clients'),
  }
  const visibleBoards = useMemo(() => paletteBoards(boards).filter((board) => matchesQuery(board.title, query)), [boards, query])
  const matchingPages = pages.filter((page) => matchesQuery(pageLabels[page.id], query))
  const cards = useMemo(() => paletteCards(boards, query, MAX_CARD_RESULTS), [boards, query])

  const go = (href: string) => {
    onOpenChange(false)
    router.push(href)
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title={t('palette.title')} description={t('palette.description')} shouldFilter={false}>
      <CommandInput value={query} onValueChange={setQuery} placeholder={t('palette.placeholder')} />
      <CommandList>
        <CommandEmpty>{t('palette.empty')}</CommandEmpty>
        {matchingPages.length > 0 ? (
          <CommandGroup heading={t('palette.pages')}>
            {matchingPages.map((page) => (
              <CommandItem key={page.id} value={`page-${page.id}`} onSelect={() => go(page.href)}>
                <CornerDownLeft className="text-foreground-3" aria-hidden />
                {pageLabels[page.id]}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {visibleBoards.length > 0 ? (
          <CommandGroup heading={t('palette.boards')}>
            {visibleBoards.map((board) => (
              <CommandItem key={board.id} value={`board-${board.id}`} onSelect={() => go(boardPath(organizationId, board.id))}>
                <span aria-hidden className="size-2.5 rounded-full" style={{ background: gradientOf(paletteFor(board.id)) }} />
                {board.title}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {cards.length > 0 ? (
          <CommandGroup heading={t('palette.cards')}>
            {cards.map((card) => (
              <CommandItem
                key={card.id}
                value={`card-${card.id}`}
                onSelect={() => go(`${boardPath(organizationId, card.boardId)}?card=${encodeURIComponent(card.id)}`)}
              >
                <FileText className="text-foreground-3" aria-hidden />
                <span className="truncate">{card.title}</span>
                <span className="ml-auto truncate type-small text-foreground-3">{card.boardTitle}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
    </CommandDialog>
  )
}
