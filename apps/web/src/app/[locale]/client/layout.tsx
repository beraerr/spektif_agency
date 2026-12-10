import type { ReactNode } from 'react'
import { ClientShell } from '@/components/client/client-shell'

/** The client portal's own light shell (backdrop, top bar, user menu); the pages only provide their content. */
export default function ClientLayout({ children }: { children: ReactNode }) {
  return <ClientShell>{children}</ClientShell>
}
