import { defineConfig } from 'vitest/config';

// `test:functions:demo` runs the DEMO_MODE=true suite alone (the other suites change and delete the demo
// accounts, which demo mode forbids); `test:functions` runs everything else.
const demoSuite = 'test/demo-mode.test.ts';
const demoMode = process.env.DEMO_MODE === 'true';

export default defineConfig({
  test: {
    include: demoMode ? [demoSuite] : ['test/**/*.test.ts'],
    exclude: demoMode ? [] : [demoSuite, '**/node_modules/**'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    // The API suite seeds the shared emulators; the suites must not run at the same time.
    fileParallelism: false
  }
});
