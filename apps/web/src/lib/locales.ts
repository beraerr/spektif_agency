// Plain module (no next-intl/server import) so client code and the middleware can share it.
export const locales = ['tr', 'en', 'pl'] as const
export type Locale = typeof locales[number]
export const DEFAULT_LOCALE: Locale = 'tr'

export function isLocale(value: string | undefined): value is Locale {
  return (locales as readonly string[]).includes(value ?? '')
}

/** Locale of a pathname such as "/en/dashboard" (the default locale when there is none). */
export function localeFromPathname(pathname: string): Locale {
  const segment = pathname.split('/')[1]
  return isLocale(segment) ? segment : DEFAULT_LOCALE
}

/** Path without a leading locale segment (`/en/auth/login` → `/auth/login`). */
export function stripLocalePrefix(pathname: string): string {
  const segments = pathname.split('/')
  if (segments.length > 1 && isLocale(segments[1])) {
    const rest = segments.slice(2).join('/')
    return rest ? `/${rest}` : '/'
  }
  return pathname || '/'
}
