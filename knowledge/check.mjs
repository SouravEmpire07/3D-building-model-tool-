#!/usr/bin/env node
// Checks knowledge/ against its own rules (see knowledge/README.md) and the repo.
// Usage: node knowledge/check.mjs [--strict]
// Exit 1 on errors; with --strict, uncovered source files are errors too.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const KB = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(KB, '..');
const STRICT = process.argv.includes('--strict');
const TYPES = new Set(['module', 'table', 'flow', 'decision', 'guide']);
const PATTERNS = new Set(['old', 'layered', 'server', 'none']);
const REQUIRED = ['id', 'type', 'title', 'summary', 'updated'];
const LISTS = ['files', 'tables', 'depends_on', 'used_by'];
const SOURCE_DIRS = ['web/app', 'web/components', 'web/lib', 'web/types'];
const SOURCE_FILES = ['web/proxy.ts', 'web/next.config.ts'];

const errors = [];
const warnings = [];
const posix = (p) => p.split(sep).join('/');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** Minimal YAML front matter: `key: value`, `key: [a, b]`, block lists `- a`. */
function parseFrontMatter(text, file) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) { errors.push(`${file}: no front matter`); return null; }
  const data = {};
  let listKey = null;
  for (const raw of m[1].split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim()) continue;
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && listKey) { data[listKey].push(item[1].trim()); continue; }
    const kv = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (!kv) { errors.push(`${file}: cannot parse header line "${raw}"`); continue; }
    const [, key, value] = kv;
    if (value === '') { data[key] = []; listKey = key; continue; }
    listKey = null;
    const inline = value.match(/^\[(.*)\]$/);
    data[key] = inline
      ? inline[1].split(',').map((s) => s.trim()).filter(Boolean)
      : value.trim();
  }
  return data;
}

const docs = walk(KB).filter((f) => f.endsWith('.md'));
const byId = new Map();
const parsed = [];

for (const full of docs) {
  const rel = posix(relative(KB, full));
  const text = readFileSync(full, 'utf8');
  const fm = parseFrontMatter(text, rel);
  if (!fm) continue;
  for (const k of REQUIRED) if (!fm[k] || (Array.isArray(fm[k]) && !fm[k].length)) errors.push(`${rel}: missing "${k}"`);
  const expectedId = rel.replace(/\.md$/, '');
  if (fm.id && fm.id !== expectedId) errors.push(`${rel}: id "${fm.id}" should be "${expectedId}"`);
  if (fm.type && !TYPES.has(fm.type)) errors.push(`${rel}: unknown type "${fm.type}"`);
  if (fm.pattern && !PATTERNS.has(fm.pattern)) errors.push(`${rel}: unknown pattern "${fm.pattern}"`);
  if (fm.type === 'module' && !fm.pattern) errors.push(`${rel}: modules need "pattern"`);
  for (const k of LISTS) if (fm[k] !== undefined && !Array.isArray(fm[k])) errors.push(`${rel}: "${k}" must be a list`);
  byId.set(expectedId, fm);
  parsed.push({ rel, full, text, fm });
}

const tableIds = new Set(parsed.filter((d) => d.fm.type === 'table').map((d) => d.rel.replace(/^tables\//, '').replace(/\.md$/, '')));
const covered = [];

for (const { rel, full, text, fm } of parsed) {
  for (const f of fm.files ?? []) {
    const p = join(ROOT, f);
    if (!existsSync(p)) errors.push(`${rel}: files entry does not exist: ${f}`);
    else covered.push(posix(f));
  }
  for (const t of fm.tables ?? []) {
    const [schema] = t.split('.');
    if (!tableIds.has(t) && !tableIds.has(schema)) errors.push(`${rel}: no table file for ${t}`);
  }
  for (const k of ['depends_on', 'used_by']) {
    for (const id of fm[k] ?? []) if (!byId.has(id)) errors.push(`${rel}: ${k} names unknown id "${id}"`);
  }
  const body = text.replace(/^---[\s\S]*?---/, '');
  for (const [, target] of body.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const path = target.split('#')[0];
    if (!existsSync(resolve(dirname(full), path))) errors.push(`${rel}: broken link ${target}`);
  }
}

// Every id named in used_by should name this file back in depends_on or files overlap — keep it a hint.
for (const { rel, fm } of parsed) {
  for (const id of fm.depends_on ?? []) {
    const other = byId.get(id);
    if (other && other.type === 'module' && fm.type === 'module' && !(other.used_by ?? []).includes(fm.id)) {
      warnings.push(`${rel}: depends on ${id}, which does not list it in used_by`);
    }
  }
}

const sources = [
  ...SOURCE_DIRS.flatMap((d) => (existsSync(join(ROOT, d)) ? walk(join(ROOT, d)) : [])),
  ...SOURCE_FILES.map((f) => join(ROOT, f)).filter(existsSync),
].map((f) => posix(relative(ROOT, f)));
const uncovered = sources.filter((s) => !covered.some((c) => (c.endsWith('/') ? s.startsWith(c) : s === c)));
for (const s of uncovered) (STRICT ? errors : warnings).push(`not covered by any module: ${s}`);

for (const w of warnings) console.log(`warn  ${w}`);
for (const e of errors) console.log(`error ${e}`);
console.log(`\n${parsed.length} files, ${errors.length} errors, ${warnings.length} warnings, ${sources.length - uncovered.length}/${sources.length} source files covered`);
process.exit(errors.length ? 1 : 0);
