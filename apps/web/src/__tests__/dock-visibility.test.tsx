import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { LayoutDashboard } from 'lucide-react'
import { MobileDock } from '@/components/shell/mobile-dock'
import { PageHeader } from '@/components/shell/page-header'
import { ShellContext } from '@/components/shell/shell-context'
import { Sidebar } from '@/components/shell/sidebar'
import { ClientSidebar } from '@/components/client/client-sidebar'
import en from '../../messages/en.json'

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
vi.mock('@/components/shell/user-menu', () => ({ UserMenu: () => null }))
vi.mock('@/components/chat/chat-unread-badge', () => ({ ChatUnreadBadge: () => null }))
vi.mock('@/contexts/live-boards-context', () => ({
  useLiveBoards: () => ({ boards: [], status: 'ready', retry: vi.fn() }),
}))
vi.mock('@/contexts/board-background-context', () => ({
  BoardBackgroundProvider: ({ children }: { children: ReactNode }) => children,
  useBoardBackgroundContext: () => ({ backgroundUrl: null, syncBackground: vi.fn() }),
}))
vi.mock('@/components/boards/board-background-cover', () => ({
  BoardBackgroundCover: () => null,
}))
vi.mock('@/lib/firebase', () => ({ db: {}, auth: {} }))

afterEach(cleanup)

const intl = (ui: React.ReactElement) =>
  render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC">{ui}</NextIntlClientProvider>)

/**
 * Tailwind `md:` (768px) is CSS media queries — jsdom does not evaluate them by window width.
 * These tests lock the classes: sidebar from md up, dock only below md, no board view switcher.
 */
describe('dock vs sidebar breakpoints', () => {
  it('hides the phone dock from md up (tablet and desktop use the sidebar)', () => {
    intl(
      <MobileDock
        label="Dock"
        activeId="dashboard"
        items={[{ id: 'dashboard', href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }]}
      />
    )
    const dock = screen.getByRole('navigation', { name: 'Dock' })
    expect(dock.hasAttribute('data-mobile-dock')).toBe(true)
    expect(dock.className).toMatch(/\bmd:hidden\b/)
    expect(document.querySelectorAll('[data-mobile-dock]')).toHaveLength(1)
  })

  it('shows the staff sidebar from md up', () => {
    intl(
      <Sidebar
        user={{ id: 'u1', name: 'Ada', role: 'admin', roleLabel: 'Admin', organizationId: 'org-1' }}
        collapsed={false}
      />
    )
    const sidebar = document.querySelector('[data-shell-sidebar]')
    expect(sidebar).toBeTruthy()
    expect(sidebar?.className).toMatch(/\bhidden\b/)
    expect(sidebar?.className).toMatch(/\bmd:block\b/)
    expect(sidebar?.className).toMatch(/\bshell-sidebar\b/)
    expect(sidebar?.className).toMatch(/\bh-full\b/)
    expect(sidebar?.className).not.toMatch(/\bmy-3\b/)
    expect(sidebar?.className).not.toMatch(/\bml-3\b/)
    expect(sidebar?.className).not.toMatch(/\brounded-card\b/)
  })

  it('shows the client sidebar from md up', () => {
    intl(<ClientSidebar userId="c1" userName="Glow" roleLabel="Client" />)
    const sidebar = document.querySelector('[data-shell-sidebar]')
    expect(sidebar).toBeTruthy()
    expect(sidebar?.className).toMatch(/\bhidden\b/)
    expect(sidebar?.className).toMatch(/\bmd:flex\b/)
    expect(sidebar?.className).toMatch(/\bshell-sidebar\b/)
    expect(sidebar?.className).toMatch(/\bh-full\b/)
  })

  it('does not render a board bottom shortcut bar', async () => {
    const { default: BoardLayout } = await import(
      '@/app/[locale]/(staff)/org/[orgId]/board/[boardId]/layout'
    )
    intl(
      <BoardLayout>
        <div>lists</div>
      </BoardLayout>
    )
    expect(document.querySelector('[data-board-shortcuts]')).toBeNull()
    expect(document.querySelectorAll('nav')).toHaveLength(0)
  })

  it('does not put board view tabs in the header', () => {
    const titleSlot = document.createElement('div')
    const actionsSlot = document.createElement('div')
    document.body.append(titleSlot, actionsSlot)
    intl(
      <ShellContext.Provider value={{ titleSlot, actionsSlot, backdropSlot: null, openPalette: () => undefined }}>
        <PageHeader title="Creative" />
      </ShellContext.Provider>
    )
    expect(titleSlot.querySelector('[data-board-view-tabs]')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Board' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Calendar' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Chat' })).toBeNull()
    expect(titleSlot.textContent).toContain('Creative')
    titleSlot.remove()
    actionsSlot.remove()
  })
})
