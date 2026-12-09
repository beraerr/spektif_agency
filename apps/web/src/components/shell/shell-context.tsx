'use client'

import { createContext, useContext } from 'react'

export interface ShellContextValue {
  /** DOM nodes of the top bar that pages fill through `PageHeader` (portals keep React context intact). */
  titleSlot: HTMLElement | null
  actionsSlot: HTMLElement | null
  openPalette: () => void
}

export const ShellContext = createContext<ShellContextValue | null>(null)

export function useShell(): ShellContextValue {
  const shell = useContext(ShellContext)
  if (!shell) throw new Error('useShell must be used inside an AppShell')
  return shell
}
