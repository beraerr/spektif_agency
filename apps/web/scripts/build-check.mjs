/**
 * Runs `next build` into `.next-check` (not `.next`) and loads non-secret
 * placeholders from `.env.check` so production config checks pass without
 * real Firebase credentials.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envFile = path.join(webRoot, '.env.check')

const env = { ...process.env, NEXT_DIST_DIR: '.next-check' }
for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) continue
  const eq = trimmed.indexOf('=')
  if (eq <= 0) continue
  const key = trimmed.slice(0, eq).trim()
  const value = trimmed.slice(eq + 1).trim()
  env[key] = value
}

const result = spawnSync('npx', ['next', 'build'], {
  cwd: webRoot,
  env,
  stdio: 'inherit',
  shell: false,
})

if (result.status !== 0) process.exit(result.status ?? 1)

// The fonts are self-hosted (src/fonts): a latin and a latin-ext file for each of the three families must be emitted.
const EXPECTED_FONT_FILES = 6
const mediaDir = path.join(webRoot, '.next-check', 'static', 'media')
const fontFiles = fs.existsSync(mediaDir) ? fs.readdirSync(mediaDir).filter(file => file.endsWith('.woff2')) : []
if (fontFiles.length < EXPECTED_FONT_FILES) {
  console.error(`build:check: expected at least ${EXPECTED_FONT_FILES} emitted .woff2 font files, found ${fontFiles.length}`)
  process.exit(1)
}
console.log(`build:check: ${fontFiles.length} font files emitted to .next-check/static/media`)
