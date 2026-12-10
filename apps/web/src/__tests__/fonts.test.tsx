import type { ReactElement, ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/font/local', () => ({
  default: (options: { variable: string }) => ({ variable: options.variable.replace(/^--/, 'fv-'), className: 'font-class' }),
}))
vi.mock('next-intl/server', () => ({
  getMessages: async () => ({}),
  getTranslations: async () => (key: string) => key,
}))
vi.mock('@/components/providers/session-provider', () => ({ NextAuthProvider: ({ children }: { children: ReactNode }) => children }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound') } }))

const FAMILIES = ['body', 'ui', 'display'] as const
const SUBSETS = ['latin', 'latin-ext'] as const

describe('self-hosted fonts', () => {
  it('the root layout puts every font variable on <body>', async () => {
    const { default: LocaleLayout } = await import('@/app/[locale]/layout')
    const html = (await LocaleLayout({ children: null, params: { locale: 'tr' } })) as ReactElement<{ children: ReactElement<{ className: string }> }>
    const className = html.props.children.props.className
    for (const family of FAMILIES) {
      for (const subset of SUBSETS) expect(className).toContain(`fv-font-${family}-${subset}`)
    }
    expect(className).toContain('font-body')
  })
})
