/**
 * Completude das máquinas: todo valor de estado declarado no código e listado em
 * `<!-- estados-do-codigo: arquivo#Tipo[.campo], ... -->` precisa aparecer na seção "## Estados" da máquina.
 *
 * TypeScript: `type Nome = 'A' | 'B'` ou o campo `campo: 'A' | 'B'` de `interface/type Nome {}`.
 * Python:
 * - `class Nome(Enum | StrEnum | (str, Enum) ...)`: conta o **valor** de cada membro (`ATIVO = 'active'` → `active`);
 *   membro com `auto()` ou valor não textual conta pelo **nome** (`ATIVO`). O valor é o que vai para banco e API.
 * - `Nome = Literal[...]`, `Nome: TypeAlias = Literal[...]` ou `type Nome = Literal[...]`.
 * - `Classe.campo` com `campo: Literal[...]` no corpo da classe (dataclass, TypedDict, pydantic).
 */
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

/** Corpo indentado de `class Nome(...):` (até a próxima linha sem indentação). */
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

/** Valores de estado declarados em `ref` (`Tipo` ou `Tipo.campo`) no texto do arquivo. */
export function declaredStates(source: string, file: string, ref: string): string[] | null {
  return file.endsWith('.py') ? pyValues(source, ref) : tsValues(source, ref);
}

export interface StatesReport { refs: string[]; missing: string[]; unresolved: string[]; /** Estados `entre crases` na 1ª coluna que nenhum tipo listado declara (aviso: derivado ou ainda não codificado). */ extra: string[] }

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Primeira coluna de cada linha da tabela de Estados (o nome do estado; a descrição de outra linha não conta). */
function firstCells(section: string): string[] {
  return section.split('\n').filter(l => /^\|/.test(l) && !/^\|\s*-/.test(l)).map(l => l.split('|')[1] || '').slice(1);
}

export function missingStates(doc: string, readSource: (f: string) => string | null): StatesReport {
  const decl = /<!--\s*estados-do-codigo:\s*([^>]*?)\s*-->/.exec(doc);
  if (!decl || !decl[1].trim()) return { refs: [], missing: [], unresolved: [], extra: [] };
  const estados = (/^## Estados\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(doc) || [])[1] || '';
  const report: StatesReport = { refs: [], missing: [], unresolved: [], extra: [] };
  const cells = firstCells(estados);
  const all = new Set<string>();
  for (const raw of decl[1].split(',').map(s => s.trim()).filter(Boolean)) {
    const [file, ref] = raw.split('#');
    const src = readSource(file);
    const values = src == null || !ref ? null : declaredStates(src, file, ref);
    if (!values) { report.unresolved.push(raw); continue; }
    report.refs.push(raw);
    for (const v of values) {
      all.add(v);
      // nome inteiro na 1ª coluna (não basta aparecer na descrição de outro estado)
      const re = new RegExp(`(^|[^\\w])${escRe(v)}([^\\w]|$)`);
      if (!cells.some(c => re.test(c))) report.missing.push(`${raw} → '${v}'`);
    }
  }
  if (report.refs.length) for (const c of cells) for (const m of c.matchAll(/`([^`]+)`/g)) if (!all.has(m[1]) && /^[\w.-]+$/.test(m[1])) report.extra.push(m[1]);
  return report;
}
