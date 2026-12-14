'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Languages } from 'lucide-react'
import { locales, type Locale } from '@/lib/locales'
import { usePathname, useRouter } from '@/lib/navigation'

/** The query string of the current URL as the object the locale-aware router expects (repeated keys become arrays). */
function queryOf(searchParams: URLSearchParams): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {}
  searchParams.forEach((value, key) => {
    const existing = query[key]
    if (existing === undefined) query[key] = value
    else query[key] = Array.isArray(existing) ? [...existing, value] : [existing, value]
  })
  return query
}

/** Switches the UI language; the page and its query stay, the middleware stores the choice in the NEXT_LOCALE cookie. */
export function useLocaleSwitch(): (next: Locale) => void {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  return (next) => {
    router.replace({ pathname, query: queryOf(searchParams) }, { locale: next })
  }
}

export function LanguageSwitcher({ triggerClassName }: { triggerClassName?: string } = {}) {
  const locale = useLocale()
  const switchTo = useLocaleSwitch()
  const t = useTranslations('settings')

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" aria-label={t('language')} className={triggerClassName}>
          <Languages className="h-[1.2rem] w-[1.2rem] mr-2" />
          <span className="text-sm font-medium uppercase">{locale}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {locales.map((code) => (
          <DropdownMenuItem key={code} onClick={() => switchTo(code)} className="flex items-center gap-2">
            <span className="w-6 text-xs font-semibold uppercase text-muted-foreground">{code}</span>
            <span>{t(`languages.${code}`)}</span>
            {locale === code && <span className="ml-auto">✓</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
