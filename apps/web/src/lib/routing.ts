import { defineRouting } from 'next-intl/routing'
import { DEFAULT_LOCALE, locales } from './locales'

/** Single routing definition shared by the middleware and the navigation helpers. */
export const routing = defineRouting({
  locales,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'always',
  // The middleware remembers the chosen language in the NEXT_LOCALE cookie (kept for a year) and reuses it for
  // unprefixed URLs such as the NextAuth sign-in page.
  localeCookie: { maxAge: 60 * 60 * 24 * 365 },
})
