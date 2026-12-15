import { readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let payload = {};
try {
  const raw = readFileSync(0, 'utf8').trim();
  if (raw) {
    payload = JSON.parse(raw);
  }
} catch {
  // Ignore malformed stdin
}

// Avoid infinite continuation loops if Stop already asked the agent to continue once
if (payload.continuationActive) {
  process.stdout.write(JSON.stringify({ decision: 'stop' }) + '\n');
  process.exit(0);
}

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const lintRun = spawnSync(process.execPath, [path.join(projectRoot, 'scripts', 'lint.mjs')], {
  cwd: projectRoot,
  encoding: 'utf8',
});

if (lintRun.status !== 0) {
  process.stdout.write(
    JSON.stringify({
      decision: 'continue',
      reason: `Stop hook lint check failed. Please fix before finishing:\n${lintRun.stderr || lintRun.stdout}`,
    }) + '\n'
  );
  process.exit(0);
}

const buildRun = spawnSync(process.execPath, [path.join(projectRoot, 'scripts', 'build.mjs')], {
  cwd: projectRoot,
  encoding: 'utf8',
});

if (buildRun.status !== 0) {
  process.stdout.write(
    JSON.stringify({
      decision: 'continue',
      reason: `Stop hook build check failed. Please fix before finishing:\n${buildRun.stderr || buildRun.stdout}`,
    }) + '\n'
  );
  process.exit(0);
}

process.stdout.write(JSON.stringify({ decision: 'stop' }) + '\n');
process.exit(0);
