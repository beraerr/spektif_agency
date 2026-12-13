'use client'

import { createContext, useContext } from 'react'

export interface ShellContextValue {
  /** DOM nodes of the top bar that pages fill through `PageHeader` (portals keep React context intact). */
  titleSlot: HTMLElement | null
  actionsSlot: HTMLElement | null
  /**
   * Full-viewport layer behind the glass chrome. Board pages portal their photo/gradient here so the
   * image continues under the sidebar and top bar.
   */
  backdropSlot: HTMLElement | null
  openPalette: () => void
}

export const ShellContext = createContext<ShellContextValue | null>(null)

export function useShell(): ShellContextValue {
  const shell = useContext(ShellContext)
  if (!shell) throw new Error('useShell must be used inside an AppShell')
  return shell
}

/** Same as `useShell` when a page may render outside the shell (returns null). */
export function useShellOptional(): ShellContextValue | null {
  return useContext(ShellContext)
}
