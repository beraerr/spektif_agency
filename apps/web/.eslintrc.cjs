/**
 * ESLint configuration of the web app.
 *
 * `i18next/no-literal-string` is the i18n regression guard: user-visible text in JSX and the user-facing attributes
 * (placeholder, title, aria-label, alt) must come from next-intl. Every other attribute (className, variant, href, ...)
 * is technical and ignored. Toast messages are covered by a dedicated `no-restricted-syntax` selector.
 */
module.exports = {
  root: true,
  extends: ['next/core-web-vitals'],
  plugins: ['i18next'],
  ignorePatterns: ['src/__opentelemetry_stubs/**'],
  rules: {
    'i18next/no-literal-string': [
      'error',
      {
        mode: 'jsx-only',
        'jsx-attributes': {
          include: ['placeholder', 'title', 'aria-label', 'alt'],
          exclude: ['.*'],
        },
        words: {
          exclude: [
            // Strings without a single letter (separators, symbols, numbers, emoji) are not translatable text.
            /^[^\p{L}]*$/u,
            // A single capital letter (logo glyph).
            /^[A-Z]$/,
            // Technical identifiers: enum values ("project_created"), MIME types ("image/"), CSS classes ("bg-red-500").
            /^[a-z0-9]*[_\-./:][a-z0-9_\-./:]*$/,
            // A list of CSS classes: every token contains a dash ("from-blue-400 to-blue-600").
            /^[\w:/[\]-]*-[\w:/[\]-]*( [\w:/[\]-]*-[\w:/[\]-]*)*$/,
            // Intl formatting options.
            /^(numeric|long|short|narrow|currency|code|symbol)$/,
          ],
        },
        callees: {
          // t(...), tCard(...), tCommon(...) return translated text; their arguments are keys.
          exclude: ['t', 't[A-Z]\\w*', 'require', 'addEventListener', 'removeEventListener', 'includes', 'indexOf'],
        },
      },
    ],
    'no-restricted-syntax': [
      'error',
      {
        selector: "CallExpression[callee.object.name='toast'] > :matches(Literal, TemplateLiteral).arguments:first-child",
        message: 'Toast messages are user-visible: translate them with next-intl.',
      },
    ],
  },
  overrides: [
    {
      files: ['**/*.test.ts', '**/*.test.tsx', 'tests/**', 'scripts/**'],
      rules: { 'i18next/no-literal-string': 'off' },
    },
  ],
}
