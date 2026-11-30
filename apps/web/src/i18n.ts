import { notFound } from 'next/navigation'
import { getRequestConfig } from 'next-intl/server'

// Can be imported from a shared config
import { locales, type Locale } from '@/lib/locales'

export { locales }
export type { Locale }

export default getRequestConfig(async ({ requestLocale }) => {
  // Get the locale from the new API
  const locale = await requestLocale
  
  // Validate that the incoming `locale` parameter is valid
  if (!locales.includes(locale as Locale)) notFound()

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default
  }
})
