import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import en from '../../messages/en.json'
import pl from '../../messages/pl.json'
import tr from '../../messages/tr.json'

export const MESSAGES = { en, pl, tr } as const
export type TestLocale = keyof typeof MESSAGES

/** Letters that exist in Turkish but not in English or Polish (written as escapes so no Turkish text sits in src): their presence means untranslated Turkish text. */
export const TURKISH_ONLY_LETTERS = /[\u00e7\u011f\u0131\u015f\u00f6\u00fc\u00c7\u011e\u0130\u015e\u00d6\u00dc]/

export function renderInLocale(locale: TestLocale, ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      {ui}
    </NextIntlClientProvider>
  )
}
