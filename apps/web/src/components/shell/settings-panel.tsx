'use client'

import { Languages, LogOut, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { useLocaleSwitch } from '@/components/language-switcher'
import { signOutEverywhere } from '@/lib/auth-client'
import { locales } from '@/lib/locales'
import { cn } from '@/lib/utils'

const THEMES = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
] as const

const choice = (selected: boolean) =>
  cn(
    'flex flex-1 items-center justify-center gap-2 rounded-inner border px-3 py-2.5 font-ui text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    selected ? 'border-transparent bg-gradient-brand text-primary-foreground' : 'border-hairline bg-glass-fill text-foreground-2 hover:bg-glass-hover'
  )

/** Theme, language and sign out as plain controls (the "More" sheet of the phone dock). */
export function SettingsPanel() {
  const tSettings = useTranslations('settings')
  const tCommon = useTranslations('common')
  const locale = useLocale()
  const switchLocale = useLocaleSwitch()
  const { theme, setTheme } = useTheme()

  return (
    <div className="mt-4 space-y-4 border-t border-hairline pt-4">
      <div>
        <p className="type-eyebrow mb-2 flex items-center gap-2 text-foreground-3">
          <Palette className="size-3" aria-hidden />
          {tSettings('theme')}
        </p>
        <div className="flex gap-2" role="group" aria-label={tSettings('theme')}>
          {THEMES.map(({ value, icon: Icon }) => (
            <button key={value} type="button" aria-pressed={theme === value} onClick={() => setTheme(value)} className={choice(theme === value)}>
              <Icon className="size-4" aria-hidden />
              {tSettings(`themes.${value}`)}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="type-eyebrow mb-2 flex items-center gap-2 text-foreground-3">
          <Languages className="size-3" aria-hidden />
          {tSettings('language')}
        </p>
        <div className="flex gap-2" role="group" aria-label={tSettings('language')}>
          {locales.map(code => (
            <button key={code} type="button" aria-pressed={locale === code} onClick={() => switchLocale(code)} className={choice(locale === code)}>
              {tSettings(`languages.${code}`)}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={() => signOutEverywhere().catch((error: unknown) => console.error('Sign-out failed:', error))}
        className="flex w-full items-center gap-3 rounded-inner px-3 py-3 font-ui text-sm font-medium text-brand-error transition-colors hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <LogOut className="size-5" aria-hidden />
        {tCommon('signOut')}
      </button>
    </div>
  )
}
