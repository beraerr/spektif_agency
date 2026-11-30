import createMiddleware from 'next-intl/middleware'
import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { locales, DEFAULT_LOCALE, type Locale } from './lib/locales'
import { homePath, loginPath } from './lib/routes'

const intlMiddleware = createMiddleware({
  // A list of all locales that are supported
  locales,

  // Used when no locale matches
  defaultLocale: DEFAULT_LOCALE,

  // Configure pathnames
  pathnames: {
    '/': '/',
    '/auth/login': '/auth/login',
    '/auth/register': '/auth/register',
    '/dashboard': '/dashboard',
    '/org/[orgId]/boards': '/org/[orgId]/boards',
    '/org/[orgId]/board/[boardId]': '/org/[orgId]/board/[boardId]',
    '/org/[orgId]/calendar': '/org/[orgId]/calendar',
    '/org/[orgId]/chat': '/org/[orgId]/chat',
    '/org/[orgId]/accounting': '/org/[orgId]/accounting',
    '/org/[orgId]/settings': '/org/[orgId]/settings'
  }
})

const secret = process.env.NEXTAUTH_SECRET
if (!secret) {
  throw new Error('NEXTAUTH_SECRET is not set. Generate one with: openssl rand -base64 32')
}

const PROTECTED_PREFIXES = ['/dashboard', '/org', '/employee', '/client']
const STAFF_ONLY_PREFIXES = ['/dashboard', '/org']

function startsWithSegment(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

export default async function middleware(request: NextRequest) {
  const [, localeSegment, ...rest] = request.nextUrl.pathname.split('/')
  const locale = (locales as readonly string[]).includes(localeSegment) ? (localeSegment as Locale) : null
  const path = `/${rest.join('/')}`

  if (locale && PROTECTED_PREFIXES.some(prefix => startsWithSegment(path, prefix))) {
    const token = await getToken({ req: request, secret })
    if (!token) {
      return NextResponse.redirect(new URL(loginPath(locale), request.url))
    }

    const isClient = token.role.toLowerCase().trim() === 'client'
    if (isClient && STAFF_ONLY_PREFIXES.some(prefix => startsWithSegment(path, prefix))) {
      return NextResponse.redirect(new URL(homePath(token.role, locale), request.url))
    }
    if (!isClient && startsWithSegment(path, '/client')) {
      return NextResponse.redirect(new URL(homePath(token.role, locale), request.url))
    }
  }

  return intlMiddleware(request)
}

export const config = {
  // Match only internationalized pathnames
  matcher: ['/', '/(tr|en|pl)/:path*']
}
