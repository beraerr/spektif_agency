import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { renderInLocale, type TestLocale } from './test-utils'
import { DemoCardForm } from '@/components/client/demo-card-form'

afterEach(cleanup)

const LOCALES: TestLocale[] = ['tr', 'en', 'pl']

function fill(values: { name: string; number: string; expiry: string; cvc: string }) {
  const [name, number, expiry, cvc] = screen.getAllByRole('textbox')
  fireEvent.change(name, { target: { value: values.name } })
  fireEvent.change(number, { target: { value: values.number } })
  fireEvent.change(expiry, { target: { value: values.expiry } })
  fireEvent.change(cvc, { target: { value: values.cvc } })
}

const nextYear = String((new Date().getFullYear() + 1) % 100).padStart(2, '0')

describe.each(LOCALES)('demo card form in %s', (locale) => {
  it('shows the demo banner', () => {
    renderInLocale(locale, <DemoCardForm amountLabel="€10" submitting={false} onValid={vi.fn()} />)
    expect(screen.getByRole('note').textContent).toMatch(/demo/i)
  })
})

describe('demo card form', () => {
  it('rejects a valid-looking number that is not a test card and does not submit', () => {
    const onValid = vi.fn()
    renderInLocale('en', <DemoCardForm amountLabel="€10" submitting={false} onValid={onValid} />)
    fill({ name: 'A Client', number: '4012888888881881', expiry: `12/${nextYear}`, cvc: '123' })
    fireEvent.click(screen.getByRole('button', { name: /pay/i }))
    expect(screen.getByRole('alert').textContent).toBe('Use a test card in the demo.')
    expect(onValid).not.toHaveBeenCalled()
  })

  it('submits a test card exactly once and shows no errors', () => {
    const onValid = vi.fn()
    renderInLocale('en', <DemoCardForm amountLabel="€10" submitting={false} onValid={onValid} />)
    fill({ name: 'A Client', number: '4242424242424242', expiry: `12/${nextYear}`, cvc: '123' })
    fireEvent.click(screen.getByRole('button', { name: /pay/i }))
    expect(screen.queryAllByRole('alert')).toHaveLength(0)
    expect(onValid).toHaveBeenCalledTimes(1)
    expect(onValid).toHaveBeenCalledWith('4242 4242 4242 4242')
  })
})
