'use client'

import { useEffect } from 'react'
import { SessionProvider, useSession } from 'next-auth/react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { isSignInInProgress, signOutEverywhere } from '@/lib/auth-client'
import { usePathname } from '@/lib/navigation'

interface Props {
  children: React.ReactNode
}

/**
 * Landing, demo entry, and auth screens: a Firebase/NextAuth mismatch is cleared
 * without navigating away. Everywhere else, sign-out may send the user to login.
 */
function isPublicPath(pathname: string): boolean {
  // `usePathname` from `@/lib/navigation` is already locale-stripped.
  return pathname === '/' || pathname === '/demo' || pathname.startsWith('/auth/')
}

/**
 * Keeps the two sessions in step: when the Firebase session is gone while
 * NextAuth still has one (or the reverse, or they belong to different users),
 * both are closed. On protected routes the user is then sent to login; on
 * public routes the mismatch is resolved silently so the landing stays put.
 */
function SessionGuard() {
  const { data: session, status } = useSession()
  const pathname = usePathname()

  useEffect(() => {
    if (status === 'loading') return

    return onAuthStateChanged(auth, firebaseUser => {
      if (isSignInInProgress()) return
      const nextAuthUserId = status === 'authenticated' ? session?.user.id : undefined
      if (firebaseUser?.uid === nextAuthUserId) return
      if (!firebaseUser && !nextAuthUserId) return

      const publicRoute = isPublicPath(pathname)
      console.warn(
        `[auth] Firebase and NextAuth sessions differ; signing out of both${publicRoute ? ' (silent, public route)' : ''}`
      )
      signOutEverywhere({ redirect: !publicRoute }).catch(error =>
        console.error('[auth] Sign-out failed:', error)
      )
    })
  }, [status, session?.user.id, pathname])

  return null
}

export function NextAuthProvider({ children }: Props) {
  return (
    <SessionProvider>
      <SessionGuard />
      {children}
    </SessionProvider>
  )
}
