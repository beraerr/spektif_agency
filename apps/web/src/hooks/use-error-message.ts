'use client'

import { useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { errorCodeOf } from '@/lib/errors'

/** Turns any error into the translated text for the current locale (backend codes -> `errors.<CODE>`). */
export function useErrorMessage(): (error: unknown) => string {
  const t = useTranslations('errors')
  return useCallback(
    (error: unknown) => {
      const { code, params } = errorCodeOf(error)
      return t(code, params)
    },
    [t]
  )
}
