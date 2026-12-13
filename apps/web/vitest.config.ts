import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The Next.js tsconfig keeps JSX untouched ("preserve"); the tests need it compiled.
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@spektif/shared/limits': path.resolve(__dirname, '../../packages/shared/src/limits.ts'),
      '@spektif/shared/calendar': path.resolve(__dirname, '../../packages/shared/src/calendar.ts'),
      '@spektif/shared/notifications': path.resolve(__dirname, '../../packages/shared/src/notifications.ts'),
      '@spektif/shared/board-backgrounds': path.resolve(__dirname, '../../packages/shared/src/board-backgrounds.ts'),
      '@spektif/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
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
