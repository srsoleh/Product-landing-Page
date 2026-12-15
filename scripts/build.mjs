import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

const filesToCopy = [
  'index.html',
  'styles.css',
  'sw.js',
  'manifest.webmanifest',
  'icon.svg',
  'assets/logo.png',
  'js/app.js',
  'js/motion.js',
  'js/hooks/useLedger.js',
  'js/hooks/useOfflineSync.js',
  'js/hooks/useNaturalLanguageParser.js',
  'db/schema.sql',
  'db/seed.sql',
];

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

let copied = 0;
for (const rel of filesToCopy) {
  const src = path.join(root, rel);
  if (!fs.existsSync(src)) {
    console.error(`[BUILD FAIL] Missing required asset: ${rel}`);
    process.exit(1);
  }
  const dest = path.join(dist, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  copied++;
}

console.log(`Build succeeded: ${copied} static PWA assets packaged into dist/.`);
