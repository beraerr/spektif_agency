import { NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import { adminAuth, adminFirestore } from './firebase-admin'
import { isEmployeeLevel } from '@/types/user'
import { loginPath } from './routes'

const secret = process.env.NEXTAUTH_SECRET
if (!secret) {
  throw new Error('NEXTAUTH_SECRET is not set. Generate one with: openssl rand -base64 32')
}

/**
 * NextAuth only keeps the UI session. The identity is Firebase Auth: the browser
 * signs in with the Firebase SDK and hands the ID token over; no password ever
 * reaches this server.
 */
export const authOptions: NextAuthOptions = {
  secret,
  providers: [
    CredentialsProvider({
      name: 'firebase',
      credentials: {
        idToken: { label: 'Firebase ID token', type: 'text' },
      },
      async authorize(credentials) {
        if (!credentials?.idToken) {
          return null
        }

        try {
          // checkRevoked also rejects disabled accounts.
          const decoded = await adminAuth().verifyIdToken(credentials.idToken, true)
          const userDoc = await adminFirestore().collection('users').doc(decoded.uid).get()
          const user = userDoc.data()
          if (!user || user.deleted === true) {
            console.error(`[auth] No active users/${decoded.uid} document for a valid ID token`)
            return null
          }
          if (typeof user.role !== 'string' || typeof user.organizationId !== 'string') {
            console.error(`[auth] users/${decoded.uid} has no role or organizationId`)
            return null
          }

          return {
            id: userDoc.id,
            email: user.email,
            name: [user.name, user.surname].filter(Boolean).join(' '),
            role: user.role,
            level: isEmployeeLevel(user.level) ? user.level : undefined,
            organizationId: user.organizationId,
          }
        } catch (error) {
          console.error('[auth] Could not verify the Firebase ID token:', error)
          return null
        }
      },
    }),
  ],
  pages: {
    // No locale prefix: the next-intl middleware redirects to the visitor's locale (cookie, then default).
    signIn: loginPath(),
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id
        token.role = user.role
        token.level = user.level
        token.organizationId = user.organizationId
      }
      return token
    },
    async session({ session, token }) {
      session.user.id = token.id
      session.user.role = token.role
      session.user.level = token.level
      session.user.organizationId = token.organizationId
      return session
    },
  },
  session: {
    strategy: 'jwt',
  },
}
