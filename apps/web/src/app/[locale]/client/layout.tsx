import type { ReactNode } from 'react'
import { DemoBanner } from '@/components/demo-banner'

/** The client portal keeps its own page chrome (6B-2); only the demo notice is shared. */
export default function ClientLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <DemoBanner />
      {children}
    </>
  )
}
