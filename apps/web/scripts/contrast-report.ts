/** Prints the contrast ratios of the panel text pairs in both themes: `bun run --cwd apps/web report:contrast`. */
import { contrastRows } from '../src/lib/design-contrast'

let failures = 0
for (const row of contrastRows()) {
  const ok = row.ratio >= row.minimum
  if (!ok) failures += 1
  console.log(`${row.theme.padEnd(5)} ${row.ratio.toFixed(2).padStart(6)}  (min ${row.minimum})  ${ok ? 'ok  ' : 'FAIL'}  ${row.label}`)
}
if (failures > 0) {
  console.error(`${failures} pair(s) below their minimum`)
  process.exit(1)
}
