#!/usr/bin/env node
/**
 * Generates favicon and app icons from apps/web/public/brand/spektif-s-512.png
 * (transparent S mark). Original brand files are never modified.
 *
 * - PNG favicons keep transparency.
 * - apple-icon / apple-touch-icon sit on a soft brand-green background (iOS has no transparency).
 *
 * Usage: node scripts/generate-brand-icons.mjs
 * Requires: Python 3 with Pillow (`pip install pillow`).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'public/brand/spektif-s-512.png')
const iconsDir = path.join(root, 'public/icons')
const appDir = path.join(root, 'src/app')

if (!existsSync(source)) {
  console.error(`Brand source missing: ${source}`)
  process.exit(1)
}

mkdirSync(iconsDir, { recursive: true })

const py = `
from PIL import Image
from pathlib import Path

src = Path(${JSON.stringify(source)})
icons = Path(${JSON.stringify(iconsDir)})
app = Path(${JSON.stringify(appDir)})
mark = Image.open(src).convert("RGBA")

# Soft brand green behind the mark for iOS (no transparency support).
APPLE_BG = (223, 245, 224, 255)  # soft mint near brand primary

def resize_mark(size: int) -> Image.Image:
    return mark.resize((size, size), Image.Resampling.LANCZOS)

def on_background(size: int, bg) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), bg)
    # Leave a little padding so the S does not touch the edges.
    pad = max(2, size // 12)
    inner = size - pad * 2
    layer = resize_mark(inner)
    canvas.alpha_composite(layer, (pad, pad))
    return canvas

# Transparent PNG favicons / PWA icons
for name, size in {
    "favicon-16.png": 16,
    "favicon-32.png": 32,
    "icon-192.png": 192,
    "icon-512.png": 512,
}.items():
    resize_mark(size).save(icons / name)

# iOS: soft brand plate
on_background(180, APPLE_BG).save(icons / "apple-touch-icon.png")
on_background(180, APPLE_BG).save(app / "apple-icon.png")

# App Router icon (transparent) + multi-size ICO
resize_mark(32).save(app / "icon.png")
resize_mark(32).save(app / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32)])

print("Brand icons written to public/icons and src/app from spektif-s-512.png")
`

const result = spawnSync('python3', ['-c', py], { encoding: 'utf8' })
if (result.status !== 0) {
  console.error(result.stderr || result.stdout || 'Failed to generate icons')
  console.error('Install Pillow (`pip install pillow`) and re-run')
  process.exit(result.status ?? 1)
}
process.stdout.write(result.stdout)

// Old crop pipeline wrote icon-source.png; remove it if still present.
const legacySource = path.join(iconsDir, 'icon-source.png')
if (existsSync(legacySource)) {
  unlinkSync(legacySource)
  console.log('Removed unused public/icons/icon-source.png')
}
