import localFont from 'next/font/local'

/*
 * Self-hosted variable fonts (SIL Open Font License 1.1, see LICENSE-*.txt in this folder), so dev, build and the
 * Docker image never download anything from Google. Each family is split into a latin and a latin-ext file (Turkish
 * and Polish letters live in latin-ext); `unicode-range` makes the browser fetch only what a page needs.
 * Both files of a family are exposed through two CSS variables that `globals.css` joins into one font stack.
 * next/font requires literal options, so the calls are spelled out.
 */

const bodyLatin = localFont({
  src: [{ path: './ibm-plex-sans-latin-wght-normal.woff2', style: 'normal', weight: '100 700' }],
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' }],
  variable: '--font-body-latin',
  display: 'swap',
})

const bodyLatinExt = localFont({
  src: [{ path: './ibm-plex-sans-latin-ext-wght-normal.woff2', style: 'normal', weight: '100 700' }],
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF' }],
  variable: '--font-body-latin-ext',
  display: 'swap',
})

const uiLatin = localFont({
  src: [{ path: './instrument-sans-latin-wght-normal.woff2', style: 'normal', weight: '400 700' }],
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' }],
  variable: '--font-ui-latin',
  display: 'swap',
})

const uiLatinExt = localFont({
  src: [{ path: './instrument-sans-latin-ext-wght-normal.woff2', style: 'normal', weight: '400 700' }],
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF' }],
  variable: '--font-ui-latin-ext',
  display: 'swap',
})

const displayLatin = localFont({
  src: [{ path: './unbounded-latin-wght-normal.woff2', style: 'normal', weight: '200 900' }],
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' }],
  variable: '--font-display-latin',
  display: 'swap',
})

const displayLatinExt = localFont({
  src: [{ path: './unbounded-latin-ext-wght-normal.woff2', style: 'normal', weight: '200 900' }],
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF' }],
  variable: '--font-display-latin-ext',
  display: 'swap',
})

/** Class names that define every font variable; applied to <body> by the locale layout. */
export const fontVariableClasses = [
  bodyLatin.variable,
  bodyLatinExt.variable,
  uiLatin.variable,
  uiLatinExt.variable,
  displayLatin.variable,
  displayLatinExt.variable,
].join(' ')
