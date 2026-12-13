import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import { renderInLocale, TURKISH_ONLY_LETTERS, type TestLocale } from './test-utils'
import { ShellContext } from '@/components/shell/shell-context'
import { apiClient } from '@/lib/api'
import type { ClientCard, ClientInvoice, ClientWorkLogEntry } from '@/types/api'
import type { ReactElement } from 'react'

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
import { MonthCalendar } from '@/components/calendar/month-calendar'
import { localCalendarDay, type CalendarEntry } from '@/lib/calendar'
import { DatePickerModal } from '@/components/board/date-picker-modal'
import { ChecklistManager } from '@/components/board/checklist-manager'
import { AttachmentModal } from '@/components/board/attachment-modal'

const LOCALES: TestLocale[] = ['en', 'pl']

// The calendar opens on the current month, so the due date of the project is a day of it.
const today = new Date()
const dueThisMonth = new Date(today.getFullYear(), today.getMonth(), 15, 10, 0).toISOString()

const project: ClientCard = {
  cardId: 'card-1',
  boardId: 'board-1',
  title: 'Launch campaign',
  description: 'Prepare the launch',
  status: 'in_progress',
  boardTitle: 'Spring campaign',
  listTitle: 'In progress',
  listIsDone: false,
  dueDate: dueThisMonth,
  attachmentCount: 1,
}
const invoiceBase = {
  title: 'Website maintenance', date: new Date(today.getFullYear(), today.getMonth(), 5).toISOString(), currency: 'EUR' as const,
  paidAt: null, paymentMethod: null, last4: null, brand: null,
}
const paidInvoice: ClientInvoice = {
  ...invoiceBase, id: 'inv-paid', amount: 450, status: 'paid', paidAt: invoiceBase.date, paymentMethod: 'card_demo', last4: '4242', brand: 'visa',
}
const pendingInvoice: ClientInvoice = { ...invoiceBase, id: 'inv-pending', amount: 450, status: 'pending' }
const unpricedInvoice: ClientInvoice = { ...invoiceBase, id: 'inv-unpriced', amount: null, status: 'pending' }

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
  // The client portal uses the motion components, which read the reduced-motion preference.
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  })
  vi.spyOn(apiClient, 'getClientCards').mockResolvedValue([project])
  vi.spyOn(apiClient, 'getClientWorkLog').mockResolvedValue([workLogEntry])
  vi.spyOn(apiClient, 'getClientInvoices').mockResolvedValue([paidInvoice, pendingInvoice, unpricedInvoice])
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const calendarDay = localCalendarDay(new Date(today.getFullYear(), today.getMonth(), 15))
const calendarEntries: CalendarEntry[] = [
  { kind: 'card', key: 'card:1', day: calendarDay, title: 'Launch campaign', cardId: 'card-1', dueDate: dueThisMonth, tone: 'upcoming' },
  {
    kind: 'item', key: 'item:1', day: calendarDay, title: 'Shoot day',
    item: {
      id: 'item-1', boardId: 'board-1', title: 'Shoot day', description: '', date: calendarDay, type: 'event',
      completed: false, organizationId: 'org-1', createdBy: 'user-1'
    }
  },
]

function visibleText(): string {
  return document.body.textContent ?? ''
}

function withShell(ui: ReactElement) {
  return (
    <ShellContext.Provider value={{ titleSlot: null, actionsSlot: null, backdropSlot: null, openPalette: () => undefined }}>
      {ui}
    </ShellContext.Provider>
  )
}

describe.each(LOCALES)('rendering in %s', locale => {
  it('client overview shows no Turkish', async () => {
    renderInLocale(locale, withShell(<ClientDashboardPage />))
    // Overview KPIs surface the next-due project title.
    await waitFor(() => expect(screen.getByText('Launch campaign')).toBeTruthy())
    expect(visibleText()).not.toMatch(TURKISH_ONLY_LETTERS)
  })

  it('month calendar shows no Turkish and starts the week on Monday', () => {
    renderInLocale(locale, <MonthCalendar entries={calendarEntries} onSelectEntry={() => undefined} onAddToDay={() => undefined} />)
    expect(screen.getByText('Launch campaign')).toBeTruthy()
    expect(screen.getByText('Shoot day')).toBeTruthy()
    const weekdayHeaders = Array.from(document.querySelectorAll('.grid-cols-7')[0].children).map(cell => cell.textContent)
    const expectedFirstDay = locale === 'en' ? 'Monday' : 'poniedziałek'
    expect(weekdayHeaders[0]).toContain(expectedFirstDay)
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
  it('finds Turkish letters in the Turkish locale (control)', () => {
    renderInLocale('tr', <MonthCalendar entries={calendarEntries} />)
    expect(screen.getByText('Launch campaign')).toBeTruthy()
    expect(visibleText()).toMatch(TURKISH_ONLY_LETTERS)
  })
})
