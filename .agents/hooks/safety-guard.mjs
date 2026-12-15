import { readFileSync } from 'node:fs';
import path from 'node:path';

let payload = {};
try {
  const raw = readFileSync(0, 'utf8').trim();
  if (raw) {
    payload = JSON.parse(raw);
  }
} catch {
  // Fail open on malformed stdin
  process.stdout.write(JSON.stringify({ decision: 'allow' }) + '\n');
  process.exit(0);
}

const toolName = String(payload?.toolCall?.name || '').toLowerCase();
const args = payload?.toolCall?.args || {};

// 1. Block edits to .env files and package lock files on write_file / edit_file
if (toolName === 'write_file' || toolName === 'edit_file') {
  const filePath = String(args.Path || args.path || '');
  const baseName = path.basename(filePath).toLowerCase();

  const isProtectedEnv = baseName === '.env' || baseName.startsWith('.env.');
  const isProtectedLock = [
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'bun.lockb',
  ].includes(baseName);

  if (isProtectedEnv || isProtectedLock) {
    process.stdout.write(
      JSON.stringify({
        decision: 'deny',
        reason: `Blocked modification to protected file "${baseName}" (.env and lock files are protected by safety-guard).`,
      }) + '\n'
    );
    process.exit(0);
  }
}

// 2. Block destructive SQL/filesystem commands on run_command
if (toolName === 'run_command') {
  const cmd = String(args.CommandLine || args.command || '');
  const blockedPatterns = [
    { re: /\bDROP\s+TABLE\b/i, msg: 'Blocked destructive DROP TABLE command.' },
    { re: /\bTRUNCATE\s+(TABLE\s+)?\w+/i, msg: 'Blocked destructive TRUNCATE command.' },
    {
      re: /Remove-Item\b[^\n]*-Recurse[^\n]*(Project\s+Edversity|d:\\Project\s+Edversity)/i,
      msg: 'Blocked recursive deletion of project root.',
    },
  ];

  for (const rule of blockedPatterns) {
    if (rule.re.test(cmd)) {
      process.stdout.write(
        JSON.stringify({ decision: 'deny', reason: rule.msg }) + '\n'
      );
      process.exit(0);
    }
  }
}

process.stdout.write(JSON.stringify({ decision: 'allow' }) + '\n');
process.exit(0);
