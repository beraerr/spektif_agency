// Plain module (no next-intl/server import) so client code and the middleware can share it.
export const locales = ['tr', 'en', 'pl'] as const
export type Locale = typeof locales[number]
export const DEFAULT_LOCALE: Locale = 'tr'
