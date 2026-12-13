import createMiddleware from 'next-intl/middleware'
import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { locales, localeFromPathname, type Locale } from './lib/locales'
import { getPathname } from './lib/navigation'
import { routing } from './lib/routing'
import { homePath, loginPath } from './lib/routes'

// Redirects unprefixed URLs ("/auth/login") to the visitor's locale (NEXT_LOCALE cookie, Accept-Language, default)
// and remembers the locale of every localized URL in the cookie.
const intlMiddleware = createMiddleware(routing)

const secret = process.env.NEXTAUTH_SECRET
if (!secret) {
  throw new Error('NEXTAUTH_SECRET is not set. Generate one with: openssl rand -base64 32')
}

const PROTECTED_PREFIXES = ['/dashboard', '/org', '/employee', '/client']
const STAFF_ONLY_PREFIXES = ['/dashboard', '/org']

function startsWithSegment(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

function redirectTo(request: NextRequest, href: string, locale: Locale): NextResponse {
  return NextResponse.redirect(new URL(getPathname({ href, locale }), request.url))
}

export default async function middleware(request: NextRequest) {
  const [, localeSegment, ...rest] = request.nextUrl.pathname.split('/')
  const hasLocale = (locales as readonly string[]).includes(localeSegment)
  // The locale of the URL; redirects keep it. Without one the default locale applies.
  const locale = localeFromPathname(request.nextUrl.pathname)
  const path = `/${rest.join('/')}`

  if (hasLocale) {
    // Signed-in visitors who open Sign in skip the form and go straight to their home.
    if (startsWithSegment(path, '/auth/login')) {
      const token = await getToken({ req: request, secret })
      const role = typeof token?.role === 'string' ? token.role : null
      if (role) {
        return redirectTo(request, homePath(role), locale)
      }
    }

    if (PROTECTED_PREFIXES.some(prefix => startsWithSegment(path, prefix))) {
      const token = await getToken({ req: request, secret })
      if (!token) {
        return redirectTo(request, loginPath(), locale)
      }

      const role = typeof token.role === 'string' ? token.role : ''
      const isClient = role.toLowerCase().trim() === 'client'
      if (isClient && STAFF_ONLY_PREFIXES.some(prefix => startsWithSegment(path, prefix))) {
        return redirectTo(request, homePath(role), locale)
      }
      if (!isClient && startsWithSegment(path, '/client')) {
        return redirectTo(request, homePath(role), locale)
      }
    }
  }

  return intlMiddleware(request)
}

export const config = {
  // Everything except the API routes, Next.js internals and files with an extension.
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
}
