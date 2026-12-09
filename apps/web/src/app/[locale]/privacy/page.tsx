import { getTranslations } from 'next-intl/server'
import { Link } from '@/lib/navigation'
import { config } from '@/lib/config'
import { GridBackdrop } from '@/components/brand/grid-backdrop'
import { Eyebrow } from '@/components/brand/eyebrow'

export default async function PrivacyPage() {
  const t = await getTranslations('privacy')

  return (
    <div className="relative min-h-screen overflow-hidden">
      <GridBackdrop />
      <main className="relative z-10 mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-24">
        <Eyebrow className="mb-4">{t('eyebrow')}</Eyebrow>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-foreground">
          {t('title')}
        </h1>
        <p className="mt-4 text-base leading-relaxed text-foreground-2">{t('comingSoon')}</p>
        <Link
          href="/"
          className="mt-8 inline-flex w-fit text-sm font-medium text-accent-text underline-offset-4 hover:underline"
        >
          {t('backHome', { productName: config.productName })}
        </Link>
      </main>
    </div>
  )
}
