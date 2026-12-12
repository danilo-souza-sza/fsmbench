/**
 * Machine completeness: every state value declared in code and listed in the frontmatter key
 * `x-fsmbench-code-states: [file#Type[.field], ...]` (or, when the key is absent, in the older comment
 * `<!-- code-states: file#Type[.field], ... -->`) must appear in the machine's "## States" section, as a whole word:
 * in the first column of a row, or inside a `backticked` span anywhere in the section (a composite state's definition
 * such as `status = 'RAW'`, a variables table). Plain text without backticks does not count (`paid` is not documented
 * by the word "paid" inside another row's description, nor by `paying`).
 *
 * TypeScript: `type Name = 'A' | 'B'` or the field `field: 'A' | 'B'` of `interface/type Name {}`.
 * Python:
 * - `class Name(Enum | StrEnum | (str, Enum) ...)`: counts each member's **value** (`ACTIVE = 'active'` → `active`);
 *   a member with `auto()` or a non-string value counts by **name** (`ACTIVE`). The value is what goes to DB and API.
 * - `Name = Literal[...]`, `Name: TypeAlias = Literal[...]` or `type Name = Literal[...]`.
 * - `Class.field` with `field: Literal[...]` in the class body (dataclass, TypedDict, pydantic).
 *
 * The Portuguese tokens (`estados-do-codigo`, `## Estados`) are still accepted.
 */
import { frontmatterList } from '../okf';

const quoted = (s: string) => [...s.matchAll(/'([^']+)'|"([^"]+)"/g)].map(m => m[1] ?? m[2]);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function tsValues(source: string, ref: string): string[] | null {
  const [name, field] = ref.split('.');
  let body: string | null = null;
  if (field) {
    const iface = new RegExp(`(?:interface|type)\\s+${esc(name)}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(source);
    const m = iface && new RegExp(`\\b${esc(field)}\\??\\s*:\\s*([^;\\n]+)`).exec(iface[1]);
    body = m && m[1];
  } else {
    const m = new RegExp(`type\\s+${esc(name)}\\s*=\\s*([^;]+);`).exec(source);
    body = m && m[1];
  }
  return body ? quoted(body) : null;
}

/** Indented body of `class Name(...):` (up to the next unindented line). */
function pyClassBody(source: string, name: string): { bases: string; body: string } | null {
  const m = new RegExp(`^class\\s+${esc(name)}\\s*(?:\\(([^)]*)\\))?\\s*:[^\\n]*\\n((?:[ \\t]+[^\\n]*\\n|\\s*\\n)*)`, 'm').exec(source + '\n');
  return m ? { bases: m[1] || '', body: m[2] } : null;
}

function pyLiteral(expr: string): string[] | null {
  const m = /Literal\[([^\]]*)\]/.exec(expr);
  return m ? quoted(m[1]) : null;
}

function pyValues(source: string, ref: string): string[] | null {
  const [name, field] = ref.split('.');
  if (field) {
    const cls = pyClassBody(source, name);
    const m = cls && new RegExp(`^[ \\t]+${esc(field)}\\s*:\\s*([^\\n=]+)`, 'm').exec(cls.body);
    return m ? pyLiteral(m[1]) : null;
  }
  const alias = new RegExp(`^(?:type\\s+)?${esc(name)}\\s*(?::\\s*TypeAlias\\s*)?=\\s*([^\\n]+)`, 'm').exec(source);
  if (alias) {
    const lit = pyLiteral(alias[1]);
    if (lit) return lit;
  }
  const cls = pyClassBody(source, name);
  if (!cls || !/Enum/.test(cls.bases)) return null;
  const out: string[] = [];
  for (const m of cls.body.matchAll(/^[ \t]+([A-Za-z_]\w*)\s*=\s*([^\n#]+)/gm)) {
    const [, member, value] = m;
    const str = /^\s*['"]([^'"]*)['"]/.exec(value);
    out.push(str ? str[1] : member);
  }
  return out.length ? out : null;
}

/** State values declared by `ref` (`Type` or `Type.field`) in the file text. */
export function declaredStates(source: string, file: string, ref: string): string[] | null {
  return file.endsWith('.py') ? pyValues(source, ref) : tsValues(source, ref);
}

export interface StatesReport { refs: string[]; missing: string[]; unresolved: string[]; /** States `in backticks` in the 1st column that no listed type declares (warning: derived or not coded yet). */ extra: string[] }

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** First column of each row of the States table (the state name; another row's description doesn't count). */
function firstCells(section: string): string[] {
  return section.split('\n').filter(l => /^\|/.test(l) && !/^\|\s*-/.test(l)).map(l => l.split('|')[1] || '').slice(1);
}

/** Every `backticked` span of the section (code values cited in definitions, variable tables or the text). */
function codeSpans(section: string): string[] {
  return [...section.matchAll(/`([^`\n]+)`/g)].map(m => m[1]);
}

export function missingStates(doc: string, readSource: (f: string) => string | null): StatesReport {
  const decl = frontmatterList(doc, 'x-fsmbench-code-states')
    ?? (/<!--\s*(?:code-states|estados-do-codigo):\s*([^>]*?)\s*-->/.exec(doc)?.[1] ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if (!decl.length) return { refs: [], missing: [], unresolved: [], extra: [] };
  const states = (/^## (?:States|Estados)\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(doc) || [])[1] || '';
  const report: StatesReport = { refs: [], missing: [], unresolved: [], extra: [] };
  const cells = firstCells(states);
  const spans = codeSpans(states);
  const all = new Set<string>();
  for (const raw of decl) {
    const [file, ref] = raw.split('#');
    const src = readSource(file);
    const values = src == null || !ref ? null : declaredStates(src, file, ref);
    if (!values) { report.unresolved.push(raw); continue; }
    report.refs.push(raw);
    for (const v of values) {
      all.add(v);
      // whole name in the 1st column (appearing in another state's description is not enough)
      const re = new RegExp(`(^|[^\\w])${escRe(v)}([^\\w]|$)`);
      if (!cells.some(c => re.test(c)) && !spans.some(c => re.test(c))) report.missing.push(`${raw} → '${v}'`);
    }
  }
  if (report.refs.length) for (const c of cells) for (const m of c.matchAll(/`([^`]+)`/g)) if (!all.has(m[1]) && /^[\w.-]+$/.test(m[1])) report.extra.push(m[1]);
  return report;
}
