'use client'

import { useMemo } from 'react'
import { useLocale } from 'next-intl'
import { createFormat, type Format } from '@/lib/format'

/** Date, number and money formatting bound to the current locale (see lib/format.ts). */
export function useFormat(): Format {
  const locale = useLocale()
  return useMemo(() => createFormat(locale), [locale])
}
