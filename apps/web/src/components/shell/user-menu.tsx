'use client'

import { Check, ChevronsUpDown, Languages, LogOut, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { PersonAvatar } from '@/components/brand/person-avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuPortal, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useLocaleSwitch } from '@/components/language-switcher'
import { signOutEverywhere } from '@/lib/auth-client'
import { locales } from '@/lib/locales'
import { cn } from '@/lib/utils'

interface UserMenuProps {
  userId: string
  name: string
  /** Already translated role label. */
  roleLabel: string
  collapsed: boolean
}

const THEMES = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
] as const

/**
 * The entries of the user menu (name, theme, language, sign out). Shared by the sidebar user block and the top
 * bar of the client portal.
 */
export function UserMenuItems({ name }: { name: string }) {
  const tSettings = useTranslations('settings')
  const tCommon = useTranslations('common')
  const locale = useLocale()
  const switchLocale = useLocaleSwitch()
  const { theme, setTheme } = useTheme()

  const themeLabels = {
    light: tSettings('themes.light'),
    dark: tSettings('themes.dark'),
    system: tSettings('themes.system'),
  } as const

  return (
    <>
      <DropdownMenuLabel className="font-ui">{name}</DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="gap-2">
          <Palette className="size-4" aria-hidden />
          {tSettings('theme')}
        </DropdownMenuSubTrigger>
        <DropdownMenuPortal>
          <DropdownMenuSubContent>
            {THEMES.map(({ value, icon: Icon }) => (
              <DropdownMenuItem key={value} onClick={() => setTheme(value)} className="gap-2">
                <Icon className="size-4" aria-hidden />
                {themeLabels[value]}
                {theme === value ? <Check className="ml-auto size-4" aria-hidden /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuPortal>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="gap-2">
          <Languages className="size-4" aria-hidden />
          {tSettings('language')}
        </DropdownMenuSubTrigger>
        <DropdownMenuPortal>
          <DropdownMenuSubContent>
            {locales.map((code) => (
              <DropdownMenuItem key={code} onClick={() => switchLocale(code)} className="gap-2">
                <span className="w-6 text-xs font-semibold uppercase text-foreground-3">{code}</span>
                {tSettings(`languages.${code}`)}
                {locale === code ? <Check className="ml-auto size-4" aria-hidden /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuPortal>
      </DropdownMenuSub>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className="gap-2"
        onClick={() => signOutEverywhere().catch((error: unknown) => console.error('Sign-out failed:', error))}
      >
        <LogOut className="size-4" aria-hidden />
        {tCommon('signOut')}
      </DropdownMenuItem>
    </>
  )
}

/** The user block at the bottom of the sidebar: avatar, name, role and a menu for theme, language and sign out. */
export function UserMenu({ userId, name, roleLabel, collapsed }: UserMenuProps) {
  const t = useTranslations('shell')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('userMenu')}
        className={cn(
          'group flex w-full items-center gap-3 rounded-inner border border-transparent p-2 text-left transition-colors hover:border-hairline hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          collapsed && 'justify-center'
        )}
      >
        <PersonAvatar id={userId} name={name} size="md" />
        {collapsed ? null : (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-ui text-sm font-semibold text-foreground">{name}</span>
              <span className="block truncate type-small text-foreground-3">{roleLabel}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-foreground-3" aria-hidden />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={collapsed ? 'right' : 'top'} align="start" className="w-56">
        <UserMenuItems name={name} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
