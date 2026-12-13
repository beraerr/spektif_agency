#!/usr/bin/env node
/**
 * Measures HTML TTFB / download for a few public-ish URLs against a running web server.
 * Optionally runs Lighthouse if `npx lighthouse` is available.
 *
 * Usage:
 *   WEB_BASE=http://127.0.0.1:3000 node scripts/perf-probe.mjs
 *   WEB_BASE=http://127.0.0.1:3000 PERF_MODE=lighthouse node scripts/perf-probe.mjs
 */
import { performance } from 'node:perf_hooks'
import { spawnSync } from 'node:child_process'

const base = (process.env.WEB_BASE ?? 'http://127.0.0.1:3000').replace(/\/$/, '')
const paths = ['/', '/en', '/tr', '/auth/login']

async function timeFetch(path) {
  const url = `${base}${path}`
  const started = performance.now()
  const response = await fetch(url, { redirect: 'manual' })
  const buffer = await response.arrayBuffer()
  const elapsed = performance.now() - started
  return {
    path,
    status: response.status,
    bytes: buffer.byteLength,
    ms: Math.round(elapsed),
  }
}

async function main() {
  console.log(`perf-probe against ${base}`)
  for (const path of paths) {
    try {
      const row = await timeFetch(path)
      console.log(`  ${row.status}  ${String(row.ms).padStart(5)}ms  ${String(row.bytes).padStart(7)}B  ${row.path}`)
    } catch (error) {
      console.error(`  FAIL ${path}:`, error instanceof Error ? error.message : error)
    }
  }

  if (process.env.PERF_MODE === 'lighthouse') {
    for (const path of ['/', '/auth/login']) {
      const url = `${base}${path}`
      console.log(`\nlighthouse ${url}`)
      const result = spawnSync(
        'npx',
        [
          '--yes',
          'lighthouse',
          url,
          '--only-categories=performance',
          '--quiet',
          '--chrome-flags=--headless --no-sandbox --disable-gpu',
          '--output=json',
          '--output-path=stdout',
        ],
        { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
      )
      if (result.status !== 0) {
        console.error(result.stderr || result.stdout || `lighthouse exited ${result.status}`)
        continue
      }
      try {
        const report = JSON.parse(result.stdout)
        const audits = report.audits ?? {}
        const pick = id => audits[id]?.numericValue
        console.log(
          JSON.stringify(
            {
              path,
              score: report.categories?.performance?.score,
              fcpMs: pick('first-contentful-paint'),
              lcpMs: pick('largest-contentful-paint'),
              ttiMs: pick('interactive'),
              tbtMs: pick('total-blocking-time'),
              speedIndexMs: pick('speed-index'),
            },
            null,
            2
          )
        )
      } catch (error) {
        console.error('Could not parse Lighthouse JSON:', error instanceof Error ? error.message : error)
      }
    }
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
