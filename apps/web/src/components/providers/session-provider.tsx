'use client'

import { useEffect } from 'react'
import { SessionProvider, useSession } from 'next-auth/react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { isSignInInProgress, signOutEverywhere } from '@/lib/auth-client'

interface Props {
  children: React.ReactNode
}

/**
 * Keeps the two sessions in step: when the Firebase session is gone while
 * NextAuth still has one (or the reverse, or they belong to different users),
 * both are closed and the user is sent to the login page.
 */
function SessionGuard() {
  const { data: session, status } = useSession()

  useEffect(() => {
    if (status === 'loading') return

    return onAuthStateChanged(auth, firebaseUser => {
      if (isSignInInProgress()) return
      const nextAuthUserId = status === 'authenticated' ? session?.user.id : undefined
      if (firebaseUser?.uid === nextAuthUserId) return
      if (!firebaseUser && !nextAuthUserId) return

      console.warn('[auth] Firebase and NextAuth sessions differ; signing out of both')
      signOutEverywhere().catch(error => console.error('[auth] Sign-out failed:', error))
    })
  }, [status, session?.user.id])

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
