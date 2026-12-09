'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Layers } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { CountUp } from '@/components/ui/count-up'
import { GlassCard } from '@/components/ui/glass-card'
import { Stagger, StaggerItem } from '@/components/ui/reveal'
import { KpiTile } from '@/components/dashboard/kpi-tile'
import { PALETTE, gradientOf, INK } from '@/lib/palette'
import { cn } from '@/lib/utils'

/** Sample series for the sparkline specimen; real screens only ever chart real data. */
const SPECIMEN_SERIES = [3, 5, 4, 8, 6, 9, 12].map((value, index) => ({ label: String(index + 1), value }))

const CARD_VARIANTS = ['default', 'raised', 'interactive'] as const
const GRADIENTS = ['--gradient-brand', '--gradient-cool', '--gradient-warm'] as const
const TYPE_SCALE = ['type-display', 'type-title', 'type-heading', 'type-body', 'type-small', 'type-eyebrow'] as const

function ThemePanel({ theme }: { theme: 'light' | 'dark' }) {
  const t = useTranslations('dev.design')
  const [replay, setReplay] = useState(0)

  return (
    <section
      className={cn(theme, 'rounded-card border border-hairline bg-background p-6 text-foreground')}
      aria-label={t(theme)}
    >
      <h2 className="type-heading mb-6">{t(theme)}</h2>

      <h3 className="type-eyebrow mb-3 text-foreground-3">{t('gradients')}</h3>
      <div className="mb-8 grid grid-cols-3 gap-3">
        {GRADIENTS.map((token) => (
          <div key={token} className="h-14 rounded-inner" style={{ background: `var(${token})` }} title={token} />
        ))}
      </div>

      <h3 className="type-eyebrow mb-3 text-foreground-3">{t('typography')}</h3>
      <div className="mb-8 space-y-1">
        {TYPE_SCALE.map((name) => (
          <p key={name} className={name}>
            {t('typeSample', { name })}
          </p>
        ))}
      </div>

      <h3 className="type-eyebrow mb-3 text-foreground-3">{t('cards')}</h3>
      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        {CARD_VARIANTS.map((variant) => (
          <GlassCard key={variant} variant={variant} className="p-4">
            <p className="type-small text-foreground-2">{variant}</p>
          </GlassCard>
        ))}
      </div>

      <h3 className="type-eyebrow mb-3 text-foreground-3">{t('buttons')}</h3>
      <div className="mb-8 flex flex-wrap gap-3">
        <Button>{t('primary')}</Button>
        <Button variant="destructive">{t('danger')}</Button>
        <Button variant="outline">{t('outline')}</Button>
        <Button variant="secondary">{t('secondary')}</Button>
        <Button variant="ghost">{t('ghost')}</Button>
        <Button disabled>{t('disabled')}</Button>
      </div>

      <h3 className="type-eyebrow mb-3 text-foreground-3">{t('chips')}</h3>
      <div className="mb-3 flex flex-wrap gap-2">
        <Chip tone="success">{t('success')}</Chip>
        <Chip tone="info">{t('info')}</Chip>
        <Chip tone="warning">{t('warning')}</Chip>
        <Chip tone="danger">{t('danger')}</Chip>
        <Chip tone="brand">{t('brand')}</Chip>
        <Chip>{t('neutral')}</Chip>
      </div>
      <div className="mb-8 flex flex-wrap gap-2">
        {PALETTE.map((pair) => (
          <span
            key={pair.id}
            className="inline-flex rounded-full px-3 py-1 font-ui text-xs font-semibold"
            style={{ background: gradientOf(pair), color: INK[pair.ink] }}
          >
            {pair.id}
          </span>
        ))}
      </div>

      <h3 className="type-eyebrow mb-3 text-foreground-3">{t('motion')}</h3>
      <Button variant="outline" size="sm" className="mb-3" onClick={() => setReplay((value) => value + 1)}>
        {t('replay')}
      </Button>
      <Stagger key={replay} className="grid gap-3 sm:grid-cols-3">
        <StaggerItem>
          <KpiTile
            label={t('kpi')}
            value={12}
            ready
            hint={t('kpiHint')}
            icon={Layers}
            spark={SPECIMEN_SERIES}
          />
        </StaggerItem>
        <StaggerItem>
          <GlassCard className="flex h-full items-center justify-center p-4">
            <CountUp key={replay} value={1280} className="type-title" />
          </GlassCard>
        </StaggerItem>
        <StaggerItem>
          <GlassCard variant="interactive" className="flex h-full items-center justify-center p-4">
            <p className="type-small text-foreground-2">{t('hover')}</p>
          </GlassCard>
        </StaggerItem>
      </Stagger>
    </section>
  )
}

/** Tokens, gradients, cards, buttons, chips and motion in both themes, side by side. */
export function DesignShowcase() {
  const t = useTranslations('dev.design')
  return (
    <main className="mx-auto max-w-7xl p-6">
      <h1 className="type-title mb-2">{t('title')}</h1>
      <p className="type-body mb-6 text-foreground-2">{t('intro')}</p>
      <div className="grid gap-6 lg:grid-cols-2">
        <ThemePanel theme="light" />
        <ThemePanel theme="dark" />
      </div>
    </main>
  )
}
