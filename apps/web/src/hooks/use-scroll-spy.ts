'use client'

import { useEffect, useState } from 'react'

/** The first id (in page order) whose section is currently in the reading band, or null. */
export function pickActiveSection(inView: ReadonlyMap<string, boolean>, ids: readonly string[]): string | null {
  return ids.find((id) => inView.get(id) === true) ?? null
}

/**
 * Scroll-spy: which of the sections (by element id) is in view. A section counts while it crosses the middle
 * band of the viewport. Without IntersectionObserver (old browsers, jsdom) nothing is reported and the nav
 * simply has no section highlighted.
 */
export function useScrollSpy(ids: readonly string[]): string | null {
  const [active, setActive] = useState<string | null>(null)
  const key = ids.join('|')

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const watched = key.split('|').filter(Boolean)
    const inView = new Map<string, boolean>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) inView.set(entry.target.id, entry.isIntersecting)
        setActive(pickActiveSection(inView, watched))
      },
      { rootMargin: '-35% 0px -55% 0px' }
    )
    for (const id of watched) {
      const element = document.getElementById(id)
      if (element) observer.observe(element)
    }
    return () => observer.disconnect()
  }, [key])

  return active
}
