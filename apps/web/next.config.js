const path = require('node:path')

/** @type {import('next').NextConfig} */
const withNextIntl = require('next-intl/plugin')('./src/i18n.ts')

const nextConfig = {
  // Verification builds (`build:check`) write to `.next-check` so they do not break a running `next dev`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Workspace package ships TypeScript sources; Next compiles them with the app.
  transpilePackages: ['@spektif/shared'],
  // Self-contained server build (`.next/standalone`) for the Docker image.
  output: 'standalone',
  experimental: {
    // Trace from the monorepo root so the workspace package and hoisted node_modules end up in the standalone output.
    outputFileTracingRoot: path.join(__dirname, '../..'),
    // Reads the service account at runtime; loaded by Node instead of being bundled.
    serverComponentsExternalPackages: ['firebase-admin'],
    // Startup checks of the production configuration (src/instrumentation.ts).
    instrumentationHook: true,
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'firebasestorage.googleapis.com' },
      { protocol: 'https', hostname: 'storage.googleapis.com' },
      { protocol: 'http', hostname: 'localhost', port: '9199' },
      { protocol: 'http', hostname: '127.0.0.1', port: '9199' },
      { protocol: 'http', hostname: '127.0.0.1', port: '19199' },
    ],
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api',
    // Disable Next.js built-in telemetry
    NEXT_TELEMETRY_DISABLED: '1',
  },
}

module.exports = withNextIntl(nextConfig)