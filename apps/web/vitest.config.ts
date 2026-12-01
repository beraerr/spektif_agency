import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The Next.js tsconfig keeps JSX untouched ("preserve"); the tests need it compiled.
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, '../../functions/src/shared'),
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    // Placeholders for the variables src/lib/config.ts requires outside development; nothing connects to them.
    env: {
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'test-project',
      NEXT_PUBLIC_FIREBASE_FUNCTIONS_URL: 'http://functions.test',
    },
  },
})
