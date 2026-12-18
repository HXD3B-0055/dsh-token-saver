/**
 * Verify the npm pack dry-run manifest contains every shipped file and no test,
 * log, temporary, or local statistics artifacts.
 *
 * Usage: node .github/scripts/verify-pack.mjs pack-dry-run.json
 */
import fs from 'node:fs';

const manifestPath = process.argv[2];
if (!manifestPath) {
  console.error('Usage: node .github/scripts/verify-pack.mjs <pack-json-file>');
  process.exit(2);
}

let parsed;
try {
  const text = fs.readFileSync(manifestPath, 'utf8');
  try {
    parsed = JSON.parse(text);
  } catch {
    // Some npm versions print notices around the JSON payload.
    const start = text.indexOf('[');
    const end = text.lastIndexOf(']');
    if (start < 0 || end <= start) throw new Error('No JSON array found in npm pack output');
    parsed = JSON.parse(text.slice(start, end + 1));
  }
} catch (error) {
  console.error(`Cannot read npm pack manifest: ${error.message}`);
  process.exit(1);
}

const entry = Array.isArray(parsed) ? parsed[0] : parsed;
if (!entry || !Array.isArray(entry.files)) {
  console.error('Unexpected npm pack JSON shape: expected an entry with a files array.');
  process.exit(1);
}

const packed = new Set(
  entry.files
    .map((file) => (typeof file === 'string' ? file : file && file.path))
    .filter((file) => typeof file === 'string')
    .map((file) => file.replace(/^\.\//, '')),
);

const required = [
  'package.json',
  'index.js',
  'client.js',
  'cordis.patch.yml',
  'icon.svg',
  'locale/en.json',
  'locale/zh.json',
  'README.md',
  'README.zh-CN.md',
  'LICENSE',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CODE_OF_CONDUCT.md',
  'docs/ARCHITECTURE.md',
  'docs/PRIVACY.md',
  'docs/RELEASE_CHECKLIST.md',
  'assets/dashboard.png',
];

const missing = required.filter((file) => !packed.has(file));
if (missing.length) {
  console.error(`Missing required package files:\n- ${missing.join('\n- ')}`);
  process.exit(1);
}

const forbiddenPatterns = [
  /^test\.mjs$/,
  /^test-client\.mjs$/,
  /token-saver-stats\.json$/,
  /(^|\/)\.tmp/,
  /^coverage\//,
  /^(\.github|docs\/\.tmp|assets\/\.tmp)\//,
  /\.log$/,
  /\.tgz$/,
];
const forbidden = [...packed].filter((file) => forbiddenPatterns.some((pattern) => pattern.test(file)));
if (forbidden.length) {
  console.error(`Unexpected files in package:\n- ${forbidden.join('\n- ')}`);
  process.exit(1);
}

console.log(`Pack check passed: ${packed.size} files, all ${required.length} required files present.`);
for (const file of [...packed].sort()) console.log(`  ${file}`);
