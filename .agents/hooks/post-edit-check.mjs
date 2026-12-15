import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

let payload = {};
try {
  const raw = readFileSync(0, 'utf8').trim();
  if (raw) {
    payload = JSON.parse(raw);
  }
} catch {
  process.stdout.write('{}\n');
  process.exit(0);
}

// Auto-format edited text/code files: trim trailing horizontal whitespace & ensure trailing newline
const filePath = String(payload?.toolCall?.args?.Path || payload?.toolCall?.args?.path || '');
const formattableExts = new Set(['.html', '.css', '.js', '.mjs', '.json', '.md', '.sql']);

if (filePath && existsSync(filePath) && formattableExts.has(path.extname(filePath).toLowerCase())) {
  try {
    const original = readFileSync(filePath, 'utf8');
    const usesCRLF = original.includes('\r\n');
    const eol = usesCRLF ? '\r\n' : '\n';
    const formatted =
      original
        .split(/\r?\n/)
        .map((line) => line.replace(/[ \t]+$/g, ''))
        .join(eol)
        .replace(/(\r?\n)*$/, '') + eol;

    if (formatted !== original) {
      writeFileSync(filePath, formatted, 'utf8');
    }
  } catch {
    // Ignore formatting errors and fail open
  }
}

process.stdout.write('{}\n');
process.exit(0);
