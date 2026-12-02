/**
 * Citações de código na documentação no formato `arquivo#símbolo`, que não envelhecem quando o código muda de linha.
 * Símbolo = declaração nomeada (`função`, `Classe.metodo`, tipo, campo), rota HTTP (`server.ts#POST /api/x`) ou vários
 * separados por vírgula (`arquivo#a,b`). Conferência textual (sem compilador), para TypeScript/JavaScript e Python.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ITEM = String.raw`(?:(?:GET|POST|PUT|PATCH|DELETE|ALL|USE) \/[^\s,\x60|)]*|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)`;
/** `arquivo#símbolo[,símbolo]` (o `NN#id` das transições não tem extensão de arquivo, então não casa). */
export const SYMBOL_REF = new RegExp(String.raw`(?<![\w./-])((?:[\w.-]+\/)*[\w.-]+\.(?:tsx?|mjs|cjs|js|py))#(${ITEM}(?:,${ITEM})*)`, 'g');

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function declaredTs(src: string, name: string): boolean {
  const n = esc(name);
  return new RegExp(`\\b(?:function\\*?|class|interface|type|enum|namespace|const|let|var)\\s+${n}(?![\\w$])`).test(src)
    || new RegExp(`(?:^|[\\s{,;(])(?:(?:async|static|public|private|protected|readonly|override|abstract|get|set)\\s+)*['"]?${n}['"]?\\??\\s*(?:<[^>\\n]*>\\s*)?[:=(]`, 'm').test(src);
}

function declaredPy(src: string, name: string): boolean {
  const n = esc(name);
  // def/class (inclusive async e métodos indentados), atribuição ou anotação de módulo/classe (dataclass, Enum)
  return new RegExp(`^[ \\t]*(?:async\\s+)?(?:def|class)\\s+${n}\\b`, 'm').test(src)
    || new RegExp(`^[ \\t]*${n}\\s*(?::[^=\\n]+)?(?:=|$)`, 'm').test(src);
}

/** O símbolo existe no texto do arquivo? Rota: a chamada `.post('/api/x'` (Express) ou `@app.post("/api/x")` (Python). */
export function hasSymbol(src: string, symbol: string, file: string): boolean {
  const route = /^(GET|POST|PUT|PATCH|DELETE|ALL|USE) (\S+)$/.exec(symbol);
  if (route) return new RegExp(`\\.${route[1].toLowerCase()}\\(\\s*['"\`]${esc(route[2])}['"\`]`).test(src);
  const declared = file.endsWith('.py') ? declaredPy : declaredTs;
  return symbol.split('.').every(name => declared(src, name));
}

/** Linhas fora de blocos ``` (índice 0-based → texto). */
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
/** Arquivos do repositório (git ls-files; sem git, varre o disco). */
export function repoFiles(root = '.'): string[] {
  if (filesCache) return filesCache;
  try {
    filesCache = execSync('git ls-files --cached --others --exclude-standard', { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean);
    return filesCache;
  } catch { /* sem git */ }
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

/** Caminho completo de uma citação possivelmente curta (`store.ts`), desempatando pelo próprio documento. */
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

/** Citações que não batem com o código. `only`: confere só citações destes arquivos de código. */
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
        if (!r.path) { problems.push({ ...at, problem: r.ambiguous ? `caminho ambíguo (${r.ambiguous.join(', ')})` : 'arquivo não existe' }); continue; }
        if (!sources.has(r.path)) sources.set(r.path, opts.readFile(r.path));
        const src = sources.get(r.path);
        if (src == null) { problems.push({ ...at, problem: 'arquivo não existe' }); continue; }
        const missing = m[2].split(',').filter(s => !hasSymbol(src, s, r.path!));
        if (missing.length) problems.push({ ...at, problem: `símbolo inexistente: ${missing.join(', ')}` });
      }
    }
  }
  return { total, problems };
}

/** Todos os .md de uma pasta (recursivo), menos os ignorados. */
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
