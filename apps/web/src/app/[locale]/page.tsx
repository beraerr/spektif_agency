'use client'

import {
  Bell,
  CalendarDays,
  LayoutDashboard,
  MessageSquare,
  Receipt,
  Users,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { ActionCard } from '@/components/brand/action-card'
import { Eyebrow } from '@/components/brand/eyebrow'
import { GlassNav } from '@/components/brand/glass-nav'
import { GridBackdrop } from '@/components/brand/grid-backdrop'
import { LogoMark } from '@/components/brand/logo-mark'
import { LanguageSwitcher } from '@/components/language-switcher'
import { Link } from '@/lib/navigation'
import { config } from '@/lib/config'
import { cn } from '@/lib/utils'
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion'
import { useScrollSpy } from '@/hooks/use-scroll-spy'

const FEATURE_ICONS = {
  boards: LayoutDashboard,
  portal: Users,
  accounting: Receipt,
  chat: MessageSquare,
  calendars: CalendarDays,
  notifications: Bell,
} as const

type FeatureKey = keyof typeof FEATURE_ICONS

const FEATURE_KEYS: FeatureKey[] = [
  'boards',
  'portal',
  'accounting',
  'chat',
  'calendars',
  'notifications',
]

export default function HomePage() {
  const t = useTranslations('landing')
  const tNav = useTranslations('nav')
  const tAuth = useTranslations('auth')
  const reduceMotion = usePrefersReducedMotion()

  const navItems = [
    { id: 'features', label: tNav('features'), href: '#features' },
    { id: 'login', label: tAuth('login'), href: '/auth/login' },
  ]
  // "Features" is the active item while that section is in view; on the hero nothing is highlighted.
  const activeSection = useScrollSpy(['features'])

  const subline = t.rich('subline', {
    agency: (chunks) => (
      <a
        href={config.clientSiteUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {chunks}
      </a>
    ),
  })

  // overflow-x-clip, not -hidden: `hidden` turns the wrapper into a scroll container (overflow-y becomes auto).
  return (
    <div className="relative min-h-screen overflow-x-clip">
      <GridBackdrop />
      <GlassNav items={navItems} activeId={activeSection} />

      <main className="relative z-10">
        <section
          className={cn(
            'mx-auto flex min-h-[100svh] max-w-5xl flex-col justify-center px-6 pb-16 pt-28 md:pt-32',
            !reduceMotion && 'animate-hero-enter'
          )}
        >
          <div className="flex flex-col items-start gap-8 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <LogoMark size={112} variant="badge" className="mb-8 items-start" />
              <Eyebrow className="mb-6">{t('eyebrow')}</Eyebrow>
              {/*
                Regression note: descenders (j, g, p, y, ş, ğ, ç) must never be cut. The display font (Unbounded) has
                tall metrics, so the line height stays at 1.15 or more, the headline has a little bottom padding, and
                no ancestor may set overflow hidden/auto/scroll (the hero enter animation only animates opacity and
                transform). `landing.test.tsx` checks the classes.
              */}
              <h1 className="pb-[0.12em] font-display text-4xl font-semibold leading-[1.15] tracking-tight text-foreground sm:text-5xl md:text-6xl lg:text-[4.25rem]">
                {t('headline')}
              </h1>
              <p className="mt-7 max-w-xl text-base leading-relaxed text-foreground-2 sm:text-lg">
                {subline}
              </p>
            </div>
          </div>

          <div className={cn('mt-12 grid gap-4', config.demoMode && 'sm:grid-cols-2')}>
            {config.demoMode ? (
              <ActionCard
                eyebrow={t('tryDemo.eyebrow')}
                title={t('tryDemo.title')}
                description={t('tryDemo.description')}
                href="/demo"
              />
            ) : null}
            <ActionCard
              eyebrow={t('signIn.eyebrow')}
              title={t('signIn.title')}
              description={t('signIn.description')}
              href="/auth/login"
            />
          </div>
        </section>

        <section id="features" className="mx-auto max-w-5xl px-6 py-20 md:py-28">
          <Eyebrow className="mb-4">{t('features.eyebrow')}</Eyebrow>
          <h2 className="font-display max-w-2xl text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
            {t('features.title')}
          </h2>
          <p className="mt-4 max-w-2xl text-foreground-2">{t('features.subtitle')}</p>

          <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURE_KEYS.map((key) => {
              const Icon = FEATURE_ICONS[key]
              return (
                <li
                  key={key}
                  className="rounded-card border border-border bg-surface-raised/70 p-5 shadow-brand"
                >
                  <div className="mb-4 inline-flex size-10 items-center justify-center rounded-full border border-border bg-surface-sunk text-accent-text">
                    <Icon className="size-5" aria-hidden />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-foreground">
                    {t(`features.items.${key}.title`)}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-foreground-2">
                    {t(`features.items.${key}.description`)}
                  </p>
                </li>
              )
            })}
          </ul>
        </section>

        {config.showClientCredit ? (
          <section className="mx-auto max-w-5xl px-6 pb-20 md:pb-28">
            <div className="rounded-card border border-border bg-surface-raised/60 px-6 py-8 shadow-brand md:px-10">
              <Eyebrow className="mb-3">{t('credit.eyebrow')}</Eyebrow>
              <p className="max-w-3xl text-base leading-relaxed text-foreground-2 md:text-lg">
                {t.rich('credit.body', {
                  productName: config.productName,
                  agency: (chunks) => (
                    <a
                      href={config.clientSiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-accent-text underline-offset-4 hover:underline"
                    >
                      {chunks}
                    </a>
                  ),
                })}
              </p>
            </div>
          </section>
        ) : null}
      </main>

      <footer className="relative z-10 border-t border-border bg-surface-sunk/80">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-10 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-display text-lg font-semibold text-foreground">{config.productName}</p>
            <p className="mt-1 text-sm text-foreground-3">{t('footer.tagline')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <Link href="/auth/login" className="text-foreground-2 hover:text-foreground">
              {tAuth('login')}
            </Link>
            <Link href="/privacy" className="text-foreground-2 hover:text-foreground">
              {t('footer.privacy')}
            </Link>
            <LanguageSwitcher />
          </div>
        </div>
      </footer>
    </div>
  )
}
