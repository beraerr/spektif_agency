#!/usr/bin/env node
/**
 * Makes WebP copies of background photos that are larger than 1 MB.
 * Keeps the originals. Usage: node scripts/optimize-backgrounds.mjs
 */
import { spawnSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { join, parse } from 'node:path'

const DIR = new URL('../public/backgrounds/', import.meta.url)
const MAX_BYTES = 1_000_000
const WIDTH = 2560
const QUALITY = 85

const magick = process.platform === 'win32' ? 'magick' : 'magick'
for (const name of readdirSync(DIR)) {
  if (!/\.(jpe?g|png)$/i.test(name)) continue
  const source = join(DIR.pathname, name)
  if (statSync(source).size <= MAX_BYTES) {
    console.log(`skip ${name} (already under 1 MB)`)
    continue
  }
  const target = join(DIR.pathname, `${parse(name).name}.webp`)
  const result = spawnSync(magick, [source, '-resize', `${WIDTH}x>`, '-quality', String(QUALITY), target], { stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
  console.log(`wrote ${parse(name).name}.webp`)
}
