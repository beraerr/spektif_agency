'use client'

import { useSyncExternalStore } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

/*
 * One shared media query for the whole page: every glass card, count-up and animation asks this, and a page can
 * hold a hundred of them. The query list and its listener exist only while something is subscribed.
 */
let media: MediaQueryList | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach(listener => listener())

function subscribe(listener: () => void): () => void {
  if (!media) {
    media = window.matchMedia(QUERY)
    media.addEventListener('change', notify)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && media) {
      media.removeEventListener('change', notify)
      media = null
    }
  }
}

const getSnapshot = (): boolean => (media ?? window.matchMedia(QUERY)).matches

/** On the server and during hydration it is `true`, so motion never flashes on before the preference is known. */
const getServerSnapshot = (): boolean => true

/** Tracks the OS "reduce motion" preference. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
