'use client'

import { useState } from 'react'
import { getSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { ActionCard } from '@/components/brand/action-card'
import { AuthPageShell } from '@/components/brand/auth-page-shell'
import { Eyebrow } from '@/components/brand/eyebrow'
import { DemoUnavailableError, RateLimitedError, signInAsDemoRole } from '@/lib/auth-client'
import { DEMO_ROLES, type DemoRole } from '@/lib/demo-accounts'
import { useRouter } from '@/lib/navigation'
import { homePath } from '@/lib/routes'
import { config } from '@/lib/config'

/** The four role cards of the public demo. A click signs in without a password (see `/api/demo/session`). */
export function DemoEntry() {
  const t = useTranslations('demo')
  const router = useRouter()
  const [pendingRole, setPendingRole] = useState<DemoRole | null>(null)
  const [error, setError] = useState('')

  const enter = async (role: DemoRole) => {
    setPendingRole(role)
    setError('')
    try {
      await signInAsDemoRole(role)
      const session = await getSession()
      if (!session) {
        throw new Error('Signed in, but NextAuth returned no session')
      }
      router.push(homePath(session.user.role))
    } catch (failure) {
      if (failure instanceof RateLimitedError) {
        setError(t('rateLimited', { seconds: failure.retryAfterSeconds }))
      } else if (failure instanceof DemoUnavailableError) {
        console.error('Demo unavailable:', failure)
        setError(t('unavailable'))
      } else {
        console.error('Demo sign-in failed:', failure)
        setError(t('failed'))
      }
      setPendingRole(null)
    }
  }

  return (
    <AuthPageShell activeId={null} size="wide">
      <div className="mb-6 space-y-2 text-center">
        <Eyebrow>{t('eyebrow')}</Eyebrow>
        <h1 className="font-display text-2xl font-bold leading-[1.12] tracking-[-0.01em] text-foreground md:text-3xl">
          {t('title', { productName: config.productName })}
        </h1>
        <p className="mx-auto max-w-xl text-sm leading-relaxed text-foreground-2">{t('intro')}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {DEMO_ROLES.map((role) => (
          <ActionCard
            key={role}
            eyebrow={t('roleEyebrow')}
            title={t(`roles.${role}.title`)}
            description={t(`roles.${role}.hint`)}
            ariaLabel={t('enterAs', { role: t(`roles.${role}.title`) })}
            disabled={pendingRole !== null}
            onClick={() => void enter(role)}
            className="p-4"
          />
        ))}
      </div>

      <p className="mt-4 text-center text-xs text-foreground-3">
        {t('resetNote')}
      </p>
      {error ? (
        <div className="mt-3 text-center text-sm text-destructive" role="alert">
          {error}
        </div>
      ) : null}
    </AuthPageShell>
  )
}
