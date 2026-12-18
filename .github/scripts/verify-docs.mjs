/**
 * Lightweight documentation check with no third-party dependencies.
 * Verifies relative links and images in Markdown, plus GitHub-style heading
 * anchors for links that point at local Markdown files.
 *
 * Usage: node .github/scripts/verify-docs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const skipDirectories = new Set(['node_modules', '.git', 'coverage', 'assets']);

function walk(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (skipDirectories.has(entry.name) || entry.name.startsWith('.tmp')) continue;
      files.push(...walk(path.join(directory, entry.name)));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      files.push(path.join(directory, entry.name));
    }
  }
  return files;
}

function githubSlug(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

function collectHeadings(markdown) {
  const counts = new Map();
  const anchors = new Set();
  let fence = null;
  for (const line of markdown.split(/\r?\n/)) {
    const marker = line.match(/^\s*(`{3,}|~{3,})/);
    if (marker) {
      const token = marker[1][0];
      if (!fence) fence = token;
      else if (fence === token) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (!heading) continue;
    const base = githubSlug(heading[1]);
    const count = counts.get(base) || 0;
    counts.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  return anchors;
}

function extractTargets(markdown) {
  // Remove fenced code between markers before scanning for links.
  const lines = [];
  let fence = null;
  for (const line of markdown.split(/\r?\n/)) {
    const marker = line.match(/^\s*(`{3,}|~{3,})/);
    if (marker) {
      const token = marker[1][0];
      if (!fence) fence = token;
      else if (fence === token) fence = null;
      lines.push('');
      continue;
    }
    lines.push(fence ? '' : line);
  }
  const visible = lines.join('\n').replace(/<!--[\s\S]*?-->/g, '');
  const targets = [];
  const inline = /!?\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g;
  for (const match of visible.matchAll(inline)) targets.push(match[1].replace(/^<|>$/g, ''));
  const definitions = /^ {0,3}\[[^\]]+\]:\s*(\S+)/gm;
  for (const match of visible.matchAll(definitions)) targets.push(match[1]);
  return targets;
}

const markdownFiles = walk(root);
const headingCache = new Map();
const errors = [];
let checkedLinks = 0;

for (const file of markdownFiles) {
  const relativeFile = path.relative(root, file).replace(/\\/g, '/');
  const markdown = fs.readFileSync(file, 'utf8');
  for (const rawTarget of extractTargets(markdown)) {
    checkedLinks += 1;
    const target = rawTarget.trim();
    if (!target || /^(https?:|mailto:|tel:|data:)/i.test(target)) continue;
    const hashIndex = target.indexOf('#');
    let pathPart = hashIndex >= 0 ? target.slice(0, hashIndex) : target;
    const fragment = hashIndex >= 0 ? target.slice(hashIndex + 1) : '';
    let decoded;
    try {
      decoded = decodeURIComponent(pathPart);
    } catch {
      errors.push(`${relativeFile}: invalid URL encoding in ${target}`);
      continue;
    }
    const destination = decoded ? path.resolve(path.dirname(file), decoded) : file;
    if (!destination.startsWith(root + path.sep) && destination !== root) {
      errors.push(`${relativeFile}: link escapes the package: ${target}`);
      continue;
    }
    if (!fs.existsSync(destination)) {
      errors.push(`${relativeFile}: missing target ${target}`);
      continue;
    }
    if (fragment && destination.toLowerCase().endsWith('.md')) {
      if (!headingCache.has(destination)) {
        headingCache.set(destination, collectHeadings(fs.readFileSync(destination, 'utf8')));
      }
      if (!headingCache.get(destination).has(fragment.toLowerCase())) {
        errors.push(`${relativeFile}: missing anchor #${fragment} in ${path.relative(root, destination).replace(/\\/g, '/')}`);
      }
    }
  }
}

if (errors.length) {
  console.error(`Documentation check failed with ${errors.length} problem(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Documentation check passed: ${markdownFiles.length} Markdown files, ${checkedLinks} local/external links inspected.`);
