/** Paths under `/public` for Spektif brand files. */

/**
 * Transparent S mark — next to every "Spektif Studio" product-name chrome
 * (public nav pills, staff/client sidebars). Prefer the 2× file for the display size.
 */
export const BRAND_MARK = {
  32: '/brand/spektif-s-32.png',
  64: '/brand/spektif-s-64.png',
  128: '/brand/spektif-s-128.png',
  256: '/brand/spektif-s-256.png',
  512: '/brand/spektif-s-512.png',
} as const

/**
 * Round badge (green topographic ring) — large emblems only (landing hero, login/demo card).
 * Use 200px for displays ≤ ~90px, 400px above that.
 */
export const BRAND_BADGE = '/brand/spektif-badge.png'
export const BRAND_BADGE_LG = '/brand/spektif-badge-400.png'

/** Badge source for a given CSS display size (retina-friendly). */
export function brandBadgeSrc(displayPx: number): string {
  return displayPx > 90 ? BRAND_BADGE_LG : BRAND_BADGE
}

/** Default small product-name mark (transparent S). */
export const BRAND_ICON = BRAND_MARK[64]
