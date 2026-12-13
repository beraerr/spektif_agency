'use client'

import { useEffect } from 'react'

/**
 * Dev-only: logs Navigation Timing / paint metrics once per full page load.
 * Used to compare `next dev` vs `next start` without clicking through the UI.
 */
export function NavTimingReporter() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return

    const report = () => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
      const paints = performance.getEntriesByType('paint')
      const fcp = paints.find(entry => entry.name === 'first-contentful-paint')
      const payload = {
        path: window.location.pathname,
        domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        loadEvent: nav ? Math.round(nav.loadEventEnd) : null,
        responseEnd: nav ? Math.round(nav.responseEnd) : null,
        firstContentfulPaint: fcp ? Math.round(fcp.startTime) : null,
        transferSize: nav?.transferSize ?? null,
      }
      console.info('[perf:nav]', JSON.stringify(payload))
    }

    if (document.readyState === 'complete') {
      // Let late paints settle.
      requestAnimationFrame(() => setTimeout(report, 0))
      return
    }

    window.addEventListener('load', () => setTimeout(report, 0), { once: true })
  }, [])

  return null
}
