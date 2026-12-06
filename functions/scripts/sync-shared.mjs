/**
 * Firebase deploys only the `functions/` folder, so `@spektif/shared` cannot stay
 * as a workspace symlink at runtime. Copy its sources into `functions/src/shared`
 * before `tsc`, which then emits them to `functions/lib/shared` with the rest of
 * the backend. The package under `packages/shared` remains the source of truth.
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const functionsRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = join(functionsRoot, '..');
const source = join(repoRoot, 'packages', 'shared', 'src');
const destination = join(functionsRoot, 'src', 'shared');

rmSync(destination, { recursive: true, force: true });
mkdirSync(destination, { recursive: true });
cpSync(source, destination, { recursive: true });
console.log(`[sync-shared] Copied ${source} → ${destination}`);
