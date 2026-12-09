import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { DemoBanner } from '@/components/demo-banner'
import { MESSAGES, renderInLocale, type TestLocale } from './test-utils'

const mocks = vi.hoisted(() => ({
  demoMode: true,
  status: 'authenticated' as 'authenticated' | 'unauthenticated' | 'loading',
}))

vi.mock('@/lib/config', () => ({
  config: {
    get demoMode() {
      return mocks.demoMode
    },
  },
}))
vi.mock('next-auth/react', () => ({ useSession: () => ({ status: mocks.status }) }))

beforeEach(() => {
  mocks.demoMode = true
  mocks.status = 'authenticated'
  window.sessionStorage.clear()
})
afterEach(cleanup)

describe('DemoBanner', () => {
  it.each(['tr', 'en', 'pl'] as TestLocale[])('shows the translated notice in %s', async locale => {
    renderInLocale(locale, <DemoBanner />)
    expect(await screen.findByText(MESSAGES[locale].demoBanner.message)).toBeTruthy()
  })

  it('stays hidden outside demo mode and for visitors who are not signed in', () => {
    mocks.demoMode = false
    const { container, unmount } = renderInLocale('en', <DemoBanner />)
    expect(container.textContent).toBe('')
    unmount()

    mocks.demoMode = true
    mocks.status = 'unauthenticated'
    const second = renderInLocale('en', <DemoBanner />)
    expect(second.container.textContent).toBe('')
  })

  it('can be dismissed for the session', async () => {
    const { unmount } = renderInLocale('en', <DemoBanner />)
    fireEvent.click(await screen.findByRole('button', { name: MESSAGES.en.demoBanner.dismiss }))
    expect(screen.queryByText(MESSAGES.en.demoBanner.message)).toBeNull()
    unmount()

    const again = renderInLocale('en', <DemoBanner />)
    expect(again.container.textContent).toBe('')
  })
})
