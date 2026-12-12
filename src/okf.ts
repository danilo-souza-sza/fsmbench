/**
 * Open Knowledge Format (OKF) v0.3: the docs folder is a bundle of markdown concepts. A `.md` file is a concept when it
 * starts with a YAML frontmatter block carrying a non-empty `type`; `index.md` (generated here) and `log.md` are
 * reserved and never concepts. Machines keep their metadata in the frontmatter (`x-fsmbench-code-states`,
 * `x-fsmbench-internal-transitions`); the older HTML comments are still read as a fallback by the checks.
 * A project opts in by having a root `index.md` with `okf_version` (written by `fsmbench index`).
 * Spec: https://github.com/open-knowledge-format/open-knowledge-format
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type Frontmatter = Record<string, string | string[]>;

const unquote = (s: string) => {
  const t = s.trim();
  return t.length >= 2 && (t[0] === '"' || t[0] === "'") && t.at(-1) === t[0] ? t.slice(1, -1) : t;
};

/**
 * Frontmatter of a document: `{ data, body }`; `data` is `{}` when the text does not start with a `---` block.
 * shortcut: flat keys only — scalars, quoted strings, inline `[a, b]` lists and block `- item` lists; no nesting,
 * multi-line strings, escapes or inline comments. Swap for a YAML parser if the docs ever need more.
 */
export function parseFrontmatter(text: string): { data: Frontmatter; body: string } {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(text);
  if (!m || m.index !== 0) return { data: {}, body: text };
  const data: Frontmatter = {};
  let key: string | null = null; // the last `key:` with no value, which a block list may follow
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item) {
      if (key) data[key] = [...(Array.isArray(data[key]) ? data[key] : []), unquote(item[1])];
      continue;
    }
    const kv = /^([\w.-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    const value = kv[2].trim();
    key = value ? null : kv[1];
    data[kv[1]] = value.startsWith('[') && value.endsWith(']')
      ? [...value.slice(1, -1).matchAll(/\s*("[^"]*"|'[^']*'|[^,]+)/g)].map(x => unquote(x[1])).filter(Boolean)
      : unquote(value);
  }
  return { data, body: text.slice(m[0].length) };
}

/** A frontmatter key as a list (a scalar counts as one item); `null` when the key is absent. */
export function frontmatterList(text: string, key: string): string[] | null {
  const v = parseFrontmatter(text).data[key];
  if (v === undefined) return null;
  return (Array.isArray(v) ? v : v.split(',')).map(s => s.trim()).filter(Boolean);
}

const str = (v: string | string[] | undefined) => (typeof v === 'string' ? v.trim() : '');
const RESERVED = ['index.md', 'log.md'];
const ROOT_FRONTMATTER = `---
okf_version: "0.3"
title: State machines and flows
description: Elements, state machines, flows and findings of this project, kept true to the code by fsmbench check.
---
`;

/** The root index's frontmatter block: the existing one (plus `okf_version` if it lacks it), else the default. */
function rootFrontmatter(root: string): string {
  const path = join(root, 'index.md');
  const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const { data, body } = parseFrontmatter(text);
  if (body === text) return ROOT_FRONTMATTER;
  const block = text.slice(0, text.length - body.length);
  return 'okf_version' in data ? block : block.replace(/^(﻿?---[ \t]*\r?\n)/, '$1okf_version: "0.3"\n');
}

/**
 * The `index.md` every directory of the bundle should have: `files` maps path → content, for each directory that holds
 * concepts (directly or below). `collisions`: files such as `INDEX.md`, which would be the same file as `index.md`
 * on a case-insensitive filesystem — that directory gets no index until the file is renamed.
 */
export function buildIndexes(root: string): { files: Map<string, string>; collisions: string[] } {
  const files = new Map<string, string>();
  const collisions: string[] = [];
  /** Types found in the directory and below (empty: nothing to list, no index). */
  const walk = (dir: string): Set<string> => {
    const groups = new Map<string, string[]>();
    const folders: string[] = [];
    const types = new Set<string>();
    let collision = false;
    for (const f of readdirSync(dir).sort()) {
      if (f.startsWith('.')) continue;
      const p = join(dir, f);
      if (statSync(p).isDirectory()) {
        const sub = walk(p);
        if (sub.size) folders.push(`* [${f}](${f}/) - ${[...sub].sort().join(', ')}`);
        for (const t of sub) types.add(t);
      } else if (f.toLowerCase() === 'index.md' && f !== 'index.md') { collision = true; collisions.push(p); }
      else if (f.endsWith('.md') && !RESERVED.includes(f)) {
        const { data } = parseFrontmatter(readFileSync(p, 'utf8'));
        const type = str(data.type);
        if (!type) continue;
        const description = str(data.description);
        if (!groups.has(type)) groups.set(type, []);
        groups.get(type)!.push(`* [${str(data.title) || f.slice(0, -3)}](${encodeURI(f)})${description ? ` - ${description}` : ''}`);
        types.add(type);
      }
    }
    const sections = [...groups.keys()].sort().map(t => `# ${t}\n\n${groups.get(t)!.join('\n')}\n`);
    if (folders.length) sections.push(`# Folders\n\n${folders.join('\n')}\n`);
    if (!collision && (sections.length || dir === root))
      files.set(join(dir, 'index.md'), (dir === root ? rootFrontmatter(root) + '\n' : '') + (sections.join('\n') || '# Folders\n'));
    return types;
  };
  if (existsSync(root)) walk(root);
  return { files, collisions };
}

/** Has the project adopted OKF? (a root `index.md` with `okf_version` in its frontmatter) */
export function okfOptedIn(root: string): boolean {
  const path = join(root, 'index.md');
  return existsSync(path) && 'okf_version' in parseFrontmatter(readFileSync(path, 'utf8')).data;
}

/** Writes the indexes that are missing or stale; returns the paths written (empty: nothing to do). */
export function writeIndexes(root: string): { written: string[]; collisions: string[] } {
  const { files, collisions } = buildIndexes(root);
  const written: string[] = [];
  for (const [path, text] of files) {
    if (existsSync(path) && readFileSync(path, 'utf8') === text) continue;
    writeFileSync(path, text);
    written.push(path);
  }
  return { written, collisions };
}

/**
 * OKF problems of an opted-in project (`null` when the project has not opted in): a machine or flow without
 * `type`, `title` or `description`, and any `index.md` that differs from what `fsmbench index` would write.
 */
export function checkOkf(root: string, docs: { name: string; text: string }[]): string[] | null {
  if (!okfOptedIn(root)) return null;
  const problems: string[] = [];
  for (const { name, text } of docs) {
    const { data } = parseFrontmatter(text);
    const missing = ['type', 'title', 'description'].filter(k => !str(data[k]));
    if (missing.length) problems.push(`${name}: frontmatter is missing ${missing.join(', ')}`);
  }
  const { files, collisions } = buildIndexes(root);
  for (const c of collisions) problems.push(`${c}: collides with the reserved index.md — rename it (e.g. GUIDE.md) and run \`fsmbench index\``);
  for (const [path, text] of files)
    if (!existsSync(path) || readFileSync(path, 'utf8') !== text) problems.push(`${path}: ${existsSync(path) ? 'stale' : 'missing'} — run \`fsmbench index\``);
  const orphans = (dir: string) => {
    for (const f of readdirSync(dir)) {
      if (f.startsWith('.')) continue;
      const p = join(dir, f);
      if (statSync(p).isDirectory()) orphans(p);
      else if (f === 'index.md' && !files.has(p)) problems.push(`${p}: no concept in this folder — delete it`);
    }
  };
  orphans(root);
  return problems;
}
