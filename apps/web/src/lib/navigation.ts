import { createNavigation } from 'next-intl/navigation'
import { routing } from './routing'

/**
 * Locale-aware replacements for the next/link and next/navigation APIs. Pass paths WITHOUT a locale prefix
 * ("/dashboard"): the current locale is added automatically.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing)
