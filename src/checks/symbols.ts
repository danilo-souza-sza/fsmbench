/**
 * Code citations in the documentation in the form `file#symbol`, which don't go stale when code moves lines.
 * Symbol = named declaration (`function`, `Class.method`, type, field), HTTP route (`server.ts#POST /api/x`) or several
 * separated by commas (`file#a,b`). Textual check (no compiler), for TypeScript/JavaScript and Python.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ITEM = String.raw`(?:(?:GET|POST|PUT|PATCH|DELETE|ALL|USE) \/[^\s,\x60|)]*|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)`;
/** `file#symbol[,symbol]` (a transition's `NN#id` has no file extension, so it doesn't match). */
export const SYMBOL_REF = new RegExp(String.raw`(?<![\w./-])((?:[\w.-]+\/)*[\w.-]+\.(?:tsx?|mjs|cjs|js|py))#(${ITEM}(?:,${ITEM})*)`, 'g');

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function declaredTs(src: string, name: string): boolean {
  const n = esc(name);
  return new RegExp(`\\b(?:function\\*?|class|interface|type|enum|namespace|const|let|var)\\s+${n}(?![\\w$])`).test(src)
    || new RegExp(`(?:^|[\\s{,;(])(?:(?:async|static|public|private|protected|readonly|override|abstract|get|set)\\s+)*['"]?${n}['"]?\\??\\s*(?:<[^>\\n]*>\\s*)?[:=(]`, 'm').test(src);
}

function declaredPy(src: string, name: string): boolean {
  const n = esc(name);
  // def/class (including async and indented methods), module/class assignment or annotation (dataclass, Enum)
  return new RegExp(`^[ \\t]*(?:async\\s+)?(?:def|class)\\s+${n}\\b`, 'm').test(src)
    || new RegExp(`^[ \\t]*${n}\\s*(?::[^=\\n]+)?(?:=|$)`, 'm').test(src);
}

/** Does the symbol exist in the file text? Route: the call `.post('/api/x'` (Express) or `@app.post("/api/x")` (Python). */
export function hasSymbol(src: string, symbol: string, file: string): boolean {
  const route = /^(GET|POST|PUT|PATCH|DELETE|ALL|USE) (\S+)$/.exec(symbol);
  if (route) return new RegExp(`\\.${route[1].toLowerCase()}\\(\\s*['"\`]${esc(route[2])}['"\`]`).test(src);
  const declared = file.endsWith('.py') ? declaredPy : declaredTs;
  return symbol.split('.').every(name => declared(src, name));
}

/** Lines outside ``` blocks (0-based index → text). */
export function proseLines(text: string): [number, string][] {
  const out: [number, string][] = [];
  let fence = false;
  text.split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) { fence = !fence; return; }
    if (!fence) out.push([i, line]);
  });
  return out;
}

let filesCache: string[] | undefined;
/** Repository files (git ls-files; without git, walks the disk). */
export function repoFiles(root = '.'): string[] {
  if (filesCache) return filesCache;
  try {
    filesCache = execSync('git ls-files --cached --others --exclude-standard', { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean);
    return filesCache;
  } catch { /* no git */ }
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(join(root, dir || '.'))) {
      if (['node_modules', '.git', 'dist', 'build', 'coverage', '__pycache__', '.venv'].includes(f)) continue;
      const p = dir ? `${dir}/${f}` : f;
      if (statSync(join(root, p)).isDirectory()) walk(p); else out.push(p);
    }
  };
  walk('');
  return (filesCache = out);
}

/** Full path of a possibly short citation (`store.ts`), breaking ties with the document itself. */
export function resolvePath(ref: string, docText: string, files: string[]): { path?: string; missing?: true; ambiguous?: string[] } {
  const clean = ref.replace(/^\.\//, '');
  if (files.includes(clean)) return { path: clean };
  const cands = files.filter(f => f.endsWith('/' + clean));
  if (cands.length === 1) return { path: cands[0] };
  if (!cands.length) return { missing: true };
  const inDoc = cands.filter(c => docText.includes(c));
  return inDoc.length === 1 ? { path: inDoc[0] } : { ambiguous: cands };
}

export interface RefProblem { doc: string; line: number; ref: string; problem: string }

/** Citations that don't match the code. `only`: check only citations of these code files. */
export function checkRefs(
  docs: { name: string; text: string }[],
  opts: { files: string[]; readFile: (f: string) => string | null; only?: string[] }
): { total: number; problems: RefProblem[] } {
  const problems: RefProblem[] = [];
  let total = 0;
  const sources = new Map<string, string | null>();
  for (const { name, text } of docs) {
    for (const [i, line] of proseLines(text)) {
      for (const m of line.matchAll(SYMBOL_REF)) {
        const r = resolvePath(m[1], text, opts.files);
        if (opts.only && !(r.path && opts.only.includes(r.path))) continue;
        total += 1;
        const at = { doc: name, line: i + 1, ref: m[0] };
        if (!r.path) { problems.push({ ...at, problem: r.ambiguous ? `ambiguous path (${r.ambiguous.join(', ')})` : 'file does not exist' }); continue; }
        if (!sources.has(r.path)) sources.set(r.path, opts.readFile(r.path));
        const src = sources.get(r.path);
        if (src == null) { problems.push({ ...at, problem: 'file does not exist' }); continue; }
        const missing = m[2].split(',').filter(s => !hasSymbol(src, s, r.path!));
        if (missing.length) problems.push({ ...at, problem: `missing symbol: ${missing.join(', ')}` });
      }
    }
  }
  return { total, problems };
}

/** All .md files under a folder (recursive), except the skipped ones. */
export function markdownFiles(dir: string, skip: string[] = []): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.md') && !skip.includes(p)) out.push(p);
    }
  };
  if (existsSync(dir)) walk(dir);
  return out.sort();
}

export const readText = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
