import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import { renderInLocale, TURKISH_ONLY_LETTERS, type TestLocale } from './test-utils'
import { apiClient } from '@/lib/api'
import type { ClientCard, ClientWorkLogEntry } from '@/types/api'

vi.mock('next-auth/react', () => ({
  useSession: () => ({
    data: { user: { id: 'user-1', name: 'Ada Client', role: 'CLIENT', organizationId: 'org-1' } },
    status: 'authenticated',
  }),
}))
vi.mock('next/navigation', () => ({
  useParams: () => ({ orgId: 'org-1', boardId: 'board-1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/navigation', () => ({
  Link: 'a',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  redirect: vi.fn(),
  getPathname: ({ href }: { href: string }) => href,
}))
vi.mock('@/lib/auth-client', () => ({ signOutEverywhere: vi.fn() }))
vi.mock('@/components/chat/chat-workspace', () => ({ ChatWorkspace: () => null }))

import ClientDashboardPage from '@/app/[locale]/client/dashboard/page'
import BoardCalendarPage from '@/app/[locale]/org/[orgId]/board/[boardId]/calendar/page'
import { DatePickerModal } from '@/components/board/date-picker-modal'
import { ChecklistManager } from '@/components/board/checklist-manager'
import { AttachmentModal } from '@/components/board/attachment-modal'

const LOCALES: TestLocale[] = ['en', 'pl']

const project: ClientCard = {
  cardId: 'card-1',
  title: 'Launch campaign',
  description: 'Prepare the launch',
  status: 'in_progress',
  boardTitle: 'Spring campaign',
  listTitle: 'In progress',
  listIsDone: false,
  dueDate: '2026-12-24T10:00:00.000Z',
  attachmentCount: 1,
}
const workLogEntry: ClientWorkLogEntry = {
  cardId: 'card-2',
  title: 'Logo draft',
  description: 'First draft of the logo',
  status: 'done',
  boardTitle: 'Spring campaign',
  listTitle: 'Done',
  listIsDone: true,
  dueDate: null,
  createdAt: '2026-11-30T09:30:00.000Z',
  attachments: [],
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined })
  vi.spyOn(apiClient, 'getClientCards').mockResolvedValue([project])
  vi.spyOn(apiClient, 'getClientWorkLog').mockResolvedValue([workLogEntry])
  vi.spyOn(apiClient, 'getCards').mockResolvedValue([
    { id: 'card-1', title: 'Launch campaign', dueDate: '2026-12-24T10:00:00.000Z', list: { title: 'To do', board: { title: 'Spring' } } },
  ])
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function visibleText(): string {
  return document.body.textContent ?? ''
}

describe.each(LOCALES)('rendering in %s', locale => {
  it('client dashboard shows no Turkish', async () => {
    renderInLocale(locale, <ClientDashboardPage />)
    await waitFor(() => expect(screen.getByText('Launch campaign')).toBeTruthy())
    expect(visibleText()).not.toMatch(TURKISH_ONLY_LETTERS)
  })

  it('board calendar shows no Turkish and starts the week on Monday', async () => {
    renderInLocale(locale, <BoardCalendarPage />)
    await waitFor(() => expect(screen.getByText('Launch campaign')).toBeTruthy())
    const expectedFirstDay = locale === 'en' ? 'Monday' : 'poniedziałek'
    expect(visibleText()).toContain(expectedFirstDay)
    expect(visibleText()).not.toMatch(TURKISH_ONLY_LETTERS)
  })

  it('card modals (dates, checklist, attachments) show no Turkish', () => {
    renderInLocale(
      locale,
      <>
        <DatePickerModal isOpen onClose={() => undefined} onSave={() => undefined} currentDate={new Date(2026, 11, 24, 10, 0)} />
        <ChecklistManager items={[{ id: '1', text: 'Write copy', done: true }]} onItemsChange={() => undefined} onDelete={() => undefined} />
        <AttachmentModal isOpen onClose={() => undefined} onUpload={() => undefined} onAddLink={() => undefined} />
      </>
    )
    expect(visibleText()).not.toMatch(TURKISH_ONLY_LETTERS)
    expect(visibleText().length).toBeGreaterThan(0)
  })
})

describe('translated output differs between locales', () => {
  it('renders different text for en and pl', () => {
    const texts = LOCALES.map(locale => {
      const { unmount } = renderInLocale(
        locale,
        <ChecklistManager items={[{ id: '1', text: 'Write copy', done: true }]} onItemsChange={() => undefined} onDelete={() => undefined} />
      )
      const text = visibleText()
      unmount()
      return text
    })
    expect(texts[0]).not.toEqual(texts[1])
  })
})

describe('the detector itself', () => {
  it('finds Turkish letters in the Turkish locale (control)', async () => {
    renderInLocale('tr', <BoardCalendarPage />)
    await waitFor(() => expect(screen.getByText('Launch campaign')).toBeTruthy())
    expect(visibleText()).toMatch(TURKISH_ONLY_LETTERS)
  })
})
