import { DEFAULT_LOCALE, locales, type Locale } from './locales'

/** Locale of a pathname such as "/en/dashboard" (the default locale when there is none). */
export function localeFromPathname(pathname: string): Locale {
  const segment = pathname.split('/')[1]
  return (locales as readonly string[]).includes(segment) ? (segment as Locale) : DEFAULT_LOCALE
}

export function loginPath(locale: Locale): string {
  return `/${locale}/auth/login`
}

/** The landing page of a role: clients and employees have their own dashboard, everyone else uses /dashboard. */
export function homePath(role: string, locale: Locale): string {
  switch (role.toLowerCase().trim()) {
    case 'client':
      return `/${locale}/client/dashboard`
    case 'employee':
      return `/${locale}/employee/dashboard`
    default:
      return `/${locale}/dashboard`
  }
}
