import localFont from 'next/font/local'

/*
 * Self-hosted variable fonts (SIL Open Font License 1.1, see LICENSE-*.txt in this folder).
 * Dev, build and the Docker image never download from Google.
 *
 * One `localFont` call per family: the latin and latin-ext subset files share one generated
 * family name and one fallback metric, so Turkish and Polish letters match ASCII. next/font
 * cannot set a different `unicode-range` per `src` entry (declarations apply to every face),
 * so both subset files are registered on the same family and the browser falls through for
 * missing glyphs. Display headings use Archivo’s width axis at 125% (“Expanded”).
 */

const body = localFont({
  src: [
    { path: './ibm-plex-sans-latin-wght-normal.woff2', style: 'normal', weight: '100 700' },
    { path: './ibm-plex-sans-latin-ext-wght-normal.woff2', style: 'normal', weight: '100 700' },
  ],
  variable: '--font-body',
  display: 'swap',
})

const ui = localFont({
  src: [
    { path: './instrument-sans-latin-wght-normal.woff2', style: 'normal', weight: '400 700' },
    { path: './instrument-sans-latin-ext-wght-normal.woff2', style: 'normal', weight: '400 700' },
  ],
  variable: '--font-ui',
  display: 'swap',
})

/** Archivo variable (wdth + wght). UI sets font-stretch: 125% for “Archivo Expanded”. */
const display = localFont({
  src: [
    { path: './archivo-latin-wdth-normal.woff2', style: 'normal', weight: '100 900' },
    { path: './archivo-latin-ext-wdth-normal.woff2', style: 'normal', weight: '100 900' },
  ],
  declarations: [{ prop: 'font-stretch', value: '62% 125%' }],
  variable: '--font-display',
  display: 'swap',
})

/** Class names that define every font variable; applied to <body> by the locale layout. */
export const fontVariableClasses = [body.variable, ui.variable, display.variable].join(' ')

/**
 * Characters that must exist in the display family’s subset files (Turkish + Polish).
 * The coverage test opens the woff2 files with fontkit.
 */
export const DISPLAY_COVERAGE_SAMPLE =
  'şŞğĞıİçÇöÖüÜąćęłńóśźżĄĆĘŁŃÓŚŹŻ'

/** Paths (relative to this folder) of the display subset files the coverage test reads. */
export const DISPLAY_FONT_FILES = [
  'archivo-latin-wdth-normal.woff2',
  'archivo-latin-ext-wdth-normal.woff2',
] as const
