/**
 * Runs the DEMO_MODE=true backend suite (functions/test/demo-mode.test.ts) in its own emulator session.
 *
 * The Functions emulator reads params from functions/.env.local, and that file wins over the environment, so
 * it is set to DEMO_MODE=true for the duration of the run and restored afterwards (or removed when it did
 * not exist). Everything else (ports, project) is the same as `test:functions:main`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(repoRoot, 'functions', '.env.local');
const previous = existsSync(envFile) ? readFileSync(envFile, 'utf8') : null;

const env = { ...process.env, FUNCTIONS_LOG_LEVEL: 'warn', DEMO_MODE: 'true' };
let status = 1;
try {
  writeFileSync(envFile, 'DEMO_MODE=true\nORGANIZATION_TIME_ZONE=Europe/Warsaw\nALLOWED_WEB_ORIGINS=\n');
  const build = spawnSync('npm', ['--prefix', 'functions', 'run', 'build'], { cwd: repoRoot, env, stdio: 'inherit' });
  if (build.status !== 0) {
    status = build.status ?? 1;
  } else {
    const run = spawnSync(
      'firebase',
      [
        'emulators:exec', '--config', 'firebase.test.json', '--only', 'auth,firestore,storage,functions',
        '--project', 'demo-spektif', '--log-verbosity', 'QUIET', 'npm --prefix functions test'
      ],
      { cwd: repoRoot, env, stdio: 'inherit' }
    );
    status = run.status ?? 1;
  }
} finally {
  if (previous === null) {
    rmSync(envFile, { force: true });
  } else {
    writeFileSync(envFile, previous);
  }
}
process.exit(status);
