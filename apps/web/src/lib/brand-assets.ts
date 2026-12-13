/** Paths under `/public` for Spektif brand files. */

/**
 * Transparent S mark sizes. Prefer the 2× file for the display size
 * (e.g. show at 28px CSS with `spektif-s-64.png` via next/image width/height 56–64).
 */
export const BRAND_MARK = {
  32: '/brand/spektif-s-32.png',
  64: '/brand/spektif-s-64.png',
  128: '/brand/spektif-s-128.png',
  256: '/brand/spektif-s-256.png',
  512: '/brand/spektif-s-512.png',
} as const

/** Default transparent S for chrome (~28–32px display, retina 64). */
export const BRAND_ICON = BRAND_MARK[64]
