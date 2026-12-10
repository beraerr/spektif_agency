#!/usr/bin/env node
/**
 * Generates favicon and app icons from apps/web/public/brand/spektif_logo_2.jpg.
 * Original brand files are never modified.
 *
 * Usage: node scripts/generate-brand-icons.mjs
 * Requires: Python 3 with Pillow (`pip install pillow`), or ImageMagick `convert`.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'public/brand/spektif_logo_2.jpg')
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
img = Image.open(src).convert("RGBA")
w, h = img.size

# Find the dark rounded square (the app mark) by its pixels instead of guessing
# proportions: dark pixels in the upper part of the image (the wordmark below is
# also dark, so stop at the first fully light row under the square).
gray = img.convert("L")
px = gray.load()
NON_BACKGROUND = 200  # "not background": the square is dark with a green mark, the page is white
dark_rows = [sum(1 for x in range(w) if px[x, y] < NON_BACKGROUND) > w * 0.25 for y in range(h)]
# The square is the longest run of consecutive "mostly dark" rows (the wordmark
# below it and any thin border lines are much shorter runs).
best, run_start = (0, -1, -1), None
for y, dark in enumerate(dark_rows + [False]):
    if dark and run_start is None:
        run_start = y
    elif not dark and run_start is not None:
        if y - run_start > best[0]:
            best = (y - run_start, run_start, y - 1)
        run_start = None
if best[0] == 0:
    raise SystemExit("Could not find the dark logo square in the source image")
_, top, bottom = best
height = bottom - top + 1
cols = [x for x in range(w) if sum(1 for y in range(top, bottom + 1) if px[x, y] < NON_BACKGROUND) > height * 0.5]
left, right = cols[0], cols[-1]
side = max(right - left + 1, bottom - top + 1)
cx, cy = (left + right + 1) // 2, (top + bottom + 1) // 2
box = (cx - side // 2, cy - side // 2, cx - side // 2 + side, cy - side // 2 + side)
icon = img.crop(box)

# Make everything outside the rounded square transparent.
from PIL import ImageDraw
SCALE = 4
mask = Image.new("L", (side * SCALE, side * SCALE), 0)
ImageDraw.Draw(mask).rounded_rectangle(
    (0, 0, side * SCALE - 1, side * SCALE - 1), radius=int(side * SCALE * 0.2), fill=255
)
icon.putalpha(mask.resize((side, side), Image.Resampling.LANCZOS))

icon.resize((512, 512), Image.Resampling.LANCZOS).save(icons / "icon-source.png")
for name, size in {
    "favicon-16.png": 16,
    "favicon-32.png": 32,
    "icon-192.png": 192,
    "icon-512.png": 512,
    "apple-touch-icon.png": 180,
}.items():
    icon.resize((size, size), Image.Resampling.LANCZOS).save(icons / name)

icon.resize((32, 32), Image.Resampling.LANCZOS).save(app / "icon.png")
icon.resize((180, 180), Image.Resampling.LANCZOS).save(app / "apple-icon.png")
icon.resize((32, 32), Image.Resampling.LANCZOS).save(
    app / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32)]
)
print("Brand icons written to public/icons and src/app")
`

const result = spawnSync('python3', ['-c', py], { encoding: 'utf8' })
if (result.status !== 0) {
  console.error(result.stderr || result.stdout || 'Failed to generate icons')
  console.error('Install Pillow (`pip install pillow`) and re-run, or generate manually from public/brand/spektif_logo_2.jpg')
  process.exit(result.status ?? 1)
}
process.stdout.write(result.stdout)
