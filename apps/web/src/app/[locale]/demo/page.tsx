import { notFound } from 'next/navigation'
import { DemoEntry } from '@/components/demo/demo-entry'
import { config, isDemoSessionEnabled } from '@/lib/config'

// Decided per request: the server flag `DEMO_MODE` is read at runtime, not baked into the build.
export const dynamic = 'force-dynamic'

/** The public demo entry. It does not exist (404) unless demo mode is on for the build and the server. */
export default function DemoPage() {
  if (!config.demoMode || !isDemoSessionEnabled()) {
    notFound()
  }
  return <DemoEntry />
}
