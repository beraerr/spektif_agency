import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import en from '../../messages/en.json'

const backdrop = { slot: null as HTMLElement | null }

vi.mock('next/image', () => ({
  default: (props: { alt: string; src: string }) => (
    <span role="img" aria-label={props.alt} data-src={props.src} />
  ),
}))
vi.mock('next/navigation', () => ({
  useParams: () => ({ orgId: 'org-1', boardId: 'board-1' }),
}))
vi.mock('@/lib/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
  usePathname: () => '/org/org-1/board/board-1',
}))
vi.mock('@/lib/firebase', () => ({ db: {}, auth: {} }))
vi.mock('@/components/shell/shell-context', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/shell/shell-context')>()
  return {
    ...actual,
    useShellOptional: () =>
      backdrop.slot
        ? {
            titleSlot: null,
            actionsSlot: null,
            backdropSlot: backdrop.slot,
            openPalette: () => undefined,
          }
        : null,
  }
})
vi.mock('@/contexts/board-background-context', () => ({
  BoardBackgroundProvider: ({ children }: { children: ReactNode }) => children,
  useBoardBackgroundContext: () => ({
    backgroundUrl: 'preset:landscape',
    loading: false,
    updateBackground: vi.fn(),
    syncBackground: vi.fn(),
    refetch: vi.fn(),
  }),
}))

afterEach(() => {
  cleanup()
  backdrop.slot = null
})

describe('board backdrop in the shell viewport', () => {
  it('portals the board cover into the shell backdrop slot (full viewport)', async () => {
    const slot = document.createElement('div')
    document.body.append(slot)
    backdrop.slot = slot

    const { default: BoardLayout } = await import(
      '@/app/[locale]/(staff)/org/[orgId]/board/[boardId]/layout'
    )
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BoardLayout>
          <div>lists</div>
        </BoardLayout>
      </NextIntlClientProvider>
    )

    expect(slot.childElementCount).toBeGreaterThan(0)
    expect(document.querySelector('[data-board-frame]')).toBeTruthy()
    expect(document.querySelector('[data-board-photo]')).toBeTruthy()
    slot.remove()
  })
})
