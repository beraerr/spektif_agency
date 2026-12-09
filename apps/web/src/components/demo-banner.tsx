'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { config } from '@/lib/config'

const DISMISSED_KEY = 'demo-banner-dismissed'

/**
 * Slim notice for signed-in users of the public demo (NEXT_PUBLIC_DEMO_MODE=true): the data is reset every
 * night. Can be dismissed for the rest of the browser session.
 */
export function DemoBanner() {
  const t = useTranslations('demoBanner')
  const { status } = useSession()
  // Start hidden: the stored choice is only known in the browser, and this avoids a flash after hydration.
  const [dismissed, setDismissed] = useState(true)

  useEffect(() => {
    setDismissed(window.sessionStorage.getItem(DISMISSED_KEY) === 'true')
  }, [])

  if (!config.demoMode || status !== 'authenticated' || dismissed) return null

  return (
    <div
      role="status"
      className="relative z-20 flex min-h-8 items-center justify-center gap-3 bg-gradient-brand px-4 py-1 font-ui text-xs font-medium text-primary-foreground shadow-[inset_0_-1px_0_#ffffff33]"
    >
      <span>{t('message')}</span>
      <button
        type="button"
        aria-label={t('dismiss')}
        className="rounded-full p-0.5 opacity-70 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2"
        onClick={() => {
          window.sessionStorage.setItem(DISMISSED_KEY, 'true')
          setDismissed(true)
        }}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}
