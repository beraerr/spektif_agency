/**
 * Pre-flight check of `bun run deploy:check`: the `prod` alias of .firebaserc must exist and
 * functions/.env.<projectId> must define the params of the functions (see functions/.env.example).
 * Nothing is sent anywhere; it only reads local files.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];

const firebasercPath = join(repoRoot, '.firebaserc');
let projectId;
if (!existsSync(firebasercPath)) {
  problems.push('.firebaserc is missing. Copy .firebaserc.example or run: firebase use --add (alias: prod)');
} else {
  projectId = JSON.parse(readFileSync(firebasercPath, 'utf8')).projects?.prod;
  if (typeof projectId !== 'string' || projectId === '' || projectId === 'your-firebase-project-id') {
    problems.push('.firebaserc has no real "prod" alias. Run: firebase use --add (choose your project, alias: prod)');
    projectId = undefined;
  }
}

if (projectId) {
  const envPath = join(repoRoot, 'functions', `.env.${projectId}`);
  if (!existsSync(envPath)) {
    problems.push(`functions/.env.${projectId} is missing. Copy functions/.env.example to it and fill in the values.`);
  } else {
    const env = parseEnv(readFileSync(envPath, 'utf8'));
    for (const name of ['ORGANIZATION_TIME_ZONE', 'DEMO_MODE', 'ALLOWED_WEB_ORIGINS']) {
      if (!env[name]) problems.push(`functions/.env.${projectId}: ${name} is not set`);
    }
    if (env.DEMO_MODE && !['true', 'false'].includes(env.DEMO_MODE)) {
      problems.push(`functions/.env.${projectId}: DEMO_MODE must be "true" or "false"`);
    }
    if (env.ORGANIZATION_TIME_ZONE) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: env.ORGANIZATION_TIME_ZONE });
      } catch {
        problems.push(`functions/.env.${projectId}: ORGANIZATION_TIME_ZONE "${env.ORGANIZATION_TIME_ZONE}" is not an IANA time zone`);
      }
    }
    for (const origin of (env.ALLOWED_WEB_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean)) {
      if (!/^https:\/\/[^/\s]+$/.test(origin)) {
        problems.push(`functions/.env.${projectId}: ALLOWED_WEB_ORIGINS entry "${origin}" must look like https://host (no path, no trailing slash)`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error('deploy:check found problems:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`deploy:check: configuration for project "${projectId}" looks complete; running the backend tests next`);
