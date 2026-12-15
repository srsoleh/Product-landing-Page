import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let errors = 0;

// 1. Validate JS/MJS syntax via node --check
const jsFiles = [
  'sw.js',
  'js/app.js',
  'js/motion.js',
  'js/hooks/useLedger.js',
  'js/hooks/useOfflineSync.js',
  'js/hooks/useNaturalLanguageParser.js',
  'scripts/serve.mjs',
  'scripts/lint.mjs',
  'scripts/build.mjs',
  '.agents/hooks/safety-guard.mjs',
  '.agents/hooks/post-edit-check.mjs',
  '.agents/hooks/stop-verify.mjs',
];

for (const rel of jsFiles) {
  const fp = path.join(root, rel);
  if (!fs.existsSync(fp)) continue;
  const res = spawnSync(process.execPath, ['--check', fp], { encoding: 'utf8' });
  if (res.status !== 0) {
    console.error(`[LINT FAIL] Syntax error in ${rel}:\n${res.stderr}`);
    errors++;
  }
}

// 2. Validate JSON files
const jsonFiles = [
  'package.json',
  'manifest.webmanifest',
  '.agents/hooks.json',
  '.agents/mcp_config.json',
];

for (const rel of jsonFiles) {
  const fp = path.join(root, rel);
  if (!fs.existsSync(fp)) continue;
  try {
    JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch (err) {
    console.error(`[LINT FAIL] Invalid JSON in ${rel}: ${err.message}`);
    errors++;
  }
}

// 3. Verify all DOM IDs referenced in js/app.js and js/motion.js exist in index.html
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const combinedJs =
  fs.readFileSync(path.join(root, 'js/app.js'), 'utf8') +
  '\n' +
  fs.readFileSync(path.join(root, 'js/motion.js'), 'utf8');
const ids = [...new Set([...combinedJs.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]))];
const missingIds = ids.filter((id) => !html.includes(`id="${id}"`));
if (missingIds.length > 0) {
  console.error(`[LINT FAIL] Missing DOM IDs in index.html: ${missingIds.join(', ')}`);
  errors++;
}

if (errors > 0) {
  console.error(`Lint failed with ${errors} error(s).`);
  process.exit(1);
}

console.log(`Lint passed: ${jsFiles.length} JS files, ${jsonFiles.length} JSON files, ${ids.length} DOM bindings verified.`);
