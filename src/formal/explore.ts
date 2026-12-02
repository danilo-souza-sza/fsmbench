/**
 * Verificação de modelo por exploração explícita de estados (BFS) sobre um `Model` de ../types.ts.
 *
 * Estado explorado = (config, fila de eventos A em trânsito, histórico projetado, nº de eventos externos usados).
 * Semântica GALS: `step` aplica o evento e a cadeia S na hora; as emissões A entram na fila. A cada passo o
 * explorador escolhe, de forma não determinística:
 * - entregar QUALQUER evento pendente (fora de ordem: a fila é um multiconjunto);
 * - duplicar um pendente (no máximo uma vez por evento: o original e a cópia ficam marcados);
 * - perder um pendente (só os que `canDrop` permite);
 * - o ambiente gerar um evento externo do cenário (só os que disparam alguma transição).
 * Invariantes `sempre` são checadas em todo estado; `quiescente` só com a fila vazia. BFS: o primeiro estado
 * que viola uma invariante dá o contraexemplo mais curto (em nº de passos, depois do prefixo `setup`).
 */
import { step, type Config, type Model, type StepResult } from './types';

export interface Scenario {
  name: string;
  description: string;
  /** Prefixo determinístico: cada evento seguido da entrega de todos os A em ordem FIFO (sem falhas). */
  setup?: string[];
  /** Eventos externos que o ambiente pode gerar neste cenário. */
  alphabet: string[];
  /** Máximo de eventos externos depois do prefixo. */
  maxExternal: number;
}

export interface Faults {
  name: string;
  /** Evento A pode ser duplicado (uma vez). */
  canDuplicate: (event: string) => boolean;
  /** Evento A pode ser perdido. */
  canDrop: (event: string) => boolean;
}

export interface Limits {
  /** Máximo de passos (externos + entregas + duplicações + perdas) depois do prefixo. */
  maxDepth: number;
  /** Máximo de eventos A em trânsito; sucessor que passa disso é podado (contado em `pruned`). */
  maxQueue: number;
  /** Teto de estados por cenário (proteção de memória); ao atingir, `truncated` = true. */
  maxStates: number;
}

export interface ExploreOptions extends Limits {
  faults: Faults;
  /** Eventos efetivos que as invariantes leem no histórico; o resto é descartado (e repetições seguidas fundidas). */
  historyEvents: Set<string>;
  /** Contraexemplos com causas distintas por invariante (padrão 1: só o mais curto). */
  maxPerInvariant?: number;
}

export interface TraceStep {
  /** 'externo' | 'entrega' | 'duplica' | 'perde' | 'prefixo' */
  kind: 'externo' | 'entrega' | 'duplica' | 'perde' | 'prefixo';
  event: string;
  /** Regiões que mudaram: 'regiao: A→B'. */
  changes: string[];
  /** Eventos A emitidos neste passo. */
  emitted: string[];
}

export interface Violation {
  invariant: string;
  /** Passos depois do prefixo. */
  length: number;
  /** Eventos externos e falhas do caminho ('externo x', 'perde y', 'duplica z'). */
  causes: string[];
  trace: TraceStep[];
  config: Config;
  pendingAtEnd: string[];
}

export interface ModelError {
  message: string;
  trace: TraceStep[];
}

export interface ExploreResult {
  scenario: string;
  faults: string;
  states: number;
  edges: number;
  pruned: number;
  truncated: boolean;
  maxDepthReached: number;
  violations: Violation[];
  modelErrors: ModelError[];
  ms: number;
  /** Eventos externos do modelo fora do alfabeto e do setup deste cenário (o cenário não os visita). */
  outsideAlphabet: string[];
}

interface QItem {
  e: string;
  /** Já duplicado (ou é a cópia). */
  d: boolean;
}

interface Node {
  c: Config;
  q: QItem[];
  h: string[];
  ext: number;
  depth: number;
  parent: string | null;
  action: { kind: TraceStep['kind']; event: string; emitted: string[] } | null;
}

const qKey = (q: QItem[]) => q.map(i => (i.d ? `${i.e}*` : i.e)).join(',');
const sortQ = (q: QItem[]) => q.sort((a, b) => (a.e === b.e ? Number(a.d) - Number(b.d) : a.e < b.e ? -1 : 1));

/** Modelo restrito às transições dos eventos alcançáveis a partir de `events` (mesma semântica, `step` mais rápido). */
function restrict<O>(model: Model<O>, events: string[]): Model<O> {
  const seen = new Set(events);
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of model.transitions)
      if (seen.has(t.event)) for (const em of t.emits || []) if (!seen.has(em.event)) { seen.add(em.event); grew = true; }
  }
  return { ...model, transitions: model.transitions.filter(t => seen.has(t.event)) };
}

export function explore<O>(model: Model<O>, scenario: Scenario, opts: ExploreOptions): ExploreResult {
  const t0 = Date.now();
  const m = restrict(model, [...(scenario.setup || []), ...scenario.alphabet]);
  const names = m.regions.map(r => r.name);
  const cKey = (c: Config) => names.map(n => c[n]).join(',');
  const cache = new Map<string, StepResult | Error>();
  const cachedStep = (c: Config, e: string): StepResult => {
    const k = `${cKey(c)}#${e}`;
    let r = cache.get(k);
    if (!r) {
      try { r = step(m, c, e); } catch (err) { r = err as Error; }
      cache.set(k, r);
    }
    if (r instanceof Error) throw r;
    return r;
  };
  const project = (h: string[], processed: string[]) => {
    let out = h;
    for (const e of processed) if (opts.historyEvents.has(e) && out[out.length - 1] !== e) out = [...out, e];
    return out;
  };
  const diff = (a: Config, b: Config) => names.filter(n => a[n] !== b[n]).map(n => `${n}: ${a[n]}→${b[n]}`);

  // Prefixo determinístico
  const prefix: TraceStep[] = [];
  let c0 = m.initial();
  let h0: string[] = [];
  for (const e of scenario.setup || []) {
    const fifo = [e];
    while (fifo.length) {
      const ev = fifo.shift()!;
      const r = step(m, c0, ev);
      prefix.push({ kind: 'prefixo', event: ev, changes: diff(c0, r.config), emitted: r.pending });
      c0 = r.config;
      h0 = project(h0, r.processed);
      fifo.push(...r.pending);
    }
  }

  const key = (n: Pick<Node, 'c' | 'q' | 'h' | 'ext'>) => `${cKey(n.c)}|${qKey(n.q)}|${n.h.join(',')}|${n.ext}`;
  const nodes = new Map<string, Node>();
  const rootKey = key({ c: c0, q: [], h: h0, ext: 0 });
  nodes.set(rootKey, { c: c0, q: [], h: h0, ext: 0, depth: 0, parent: null, action: null });

  const traceOf = (k: string): TraceStep[] => {
    const steps: TraceStep[] = [];
    for (let n = nodes.get(k)!; n.parent; ) {
      const p = nodes.get(n.parent)!;
      const a = n.action!;
      steps.unshift({ kind: a.kind, event: a.event, changes: diff(p.c, n.c), emitted: a.emitted });
      n = p;
    }
    return [...prefix, ...steps];
  };

  // Por invariante: até `maxPerInvariant` contraexemplos com causas distintas. Causa = eventos externos e falhas
  // (perde/duplica) do caminho; um caminho que contém todas as causas de um já registrado é a mesma violação.
  const violations = new Map<string, Violation[]>();
  const modelErrors: ModelError[] = [];
  const causesOf = (k: string) => {
    const out = new Set<string>();
    for (let n = nodes.get(k)!; n.parent; n = nodes.get(n.parent)!) if (n.action!.kind !== 'entrega') out.add(`${n.action!.kind} ${n.action!.event}`);
    return out;
  };
  const check = (k: string, n: Node) => {
    for (const inv of m.invariants) {
      const found = violations.get(inv.id) || [];
      if (found.length >= (opts.maxPerInvariant ?? 1)) continue;
      if (inv.checkAt === 'quiescente' && n.q.length) continue;
      if (inv.holds(n.c, n.h)) continue;
      const causes = causesOf(k);
      if (found.some(v => v.causes.every(x => causes.has(x)))) continue;
      found.push({ invariant: inv.id, length: n.depth, causes: [...causes], trace: traceOf(k), config: n.c, pendingAtEnd: n.q.map(i => i.e) });
      violations.set(inv.id, found);
    }
  };
  check(rootKey, nodes.get(rootKey)!);

  let frontier = [rootKey];
  let edges = 0;
  let pruned = 0;
  let truncated = false;
  let maxDepthReached = 0;
  const allowed = new Set(scenario.alphabet);

  const add = (parentKey: string, parent: Node, next: Omit<Node, 'depth' | 'parent' | 'action'>, action: Node['action'], out: string[]) => {
    edges++;
    if (next.q.length > opts.maxQueue) { pruned++; return; }
    sortQ(next.q);
    const k = key(next);
    if (nodes.has(k)) return;
    if (nodes.size >= opts.maxStates) { truncated = true; return; }
    const n: Node = { ...next, depth: parent.depth + 1, parent: parentKey, action };
    nodes.set(k, n);
    maxDepthReached = Math.max(maxDepthReached, n.depth);
    check(k, n);
    out.push(k);
  };

  while (frontier.length && !truncated) {
    const next: string[] = [];
    for (const k of frontier) {
      const n = nodes.get(k)!;
      if (n.depth >= opts.maxDepth) continue;
      const apply = (e: string, q: QItem[], ext: number, kind: TraceStep['kind']) => {
        let r: StepResult;
        try { r = cachedStep(n.c, e); } catch (err) {
          if (modelErrors.length < 5) modelErrors.push({ message: (err as Error).message, trace: [...traceOf(k), { kind, event: e, changes: [], emitted: [] }] });
          return;
        }
        if (kind === 'externo' && !r.fired.length) return; // evento ignorado: não gera estado novo
        add(k, n, { c: r.config, q: [...q, ...r.pending.map(e2 => ({ e: e2, d: false }))], h: project(n.h, r.processed), ext }, { kind, event: e, emitted: r.pending }, next);
      };
      // Eventos em trânsito (itens iguais dão o mesmo sucessor: só o primeiro)
      n.q.forEach((it, i) => {
        if (i > 0 && n.q[i - 1].e === it.e && n.q[i - 1].d === it.d) return;
        const rest = n.q.filter((_, j) => j !== i);
        apply(it.e, rest, n.ext, 'entrega');
        if (!it.d && opts.faults.canDuplicate(it.e))
          add(k, n, { c: n.c, q: [...rest, { e: it.e, d: true }, { e: it.e, d: true }], h: n.h, ext: n.ext }, { kind: 'duplica', event: it.e, emitted: [] }, next);
        if (opts.faults.canDrop(it.e)) add(k, n, { c: n.c, q: rest, h: n.h, ext: n.ext }, { kind: 'perde', event: it.e, emitted: [] }, next);
      });
      // Ambiente
      if (n.ext < scenario.maxExternal) for (const e of allowed) apply(e, n.q, n.ext + 1, 'externo');
    }
    frontier = next;
  }

  return {
    scenario: scenario.name,
    faults: opts.faults.name,
    states: nodes.size,
    edges,
    pruned,
    truncated,
    maxDepthReached,
    violations: [...violations.values()].flat().sort((a, b) => a.invariant.localeCompare(b.invariant, 'en', { numeric: true }) || a.length - b.length),
    modelErrors,
    ms: Date.now() - t0,
    outsideAlphabet: model.externalEvents.filter(e => !scenario.alphabet.includes(e) && !(scenario.setup || []).includes(e))
  };
}

/** Contraexemplo em uma linha por passo. */
export function formatTrace(trace: TraceStep[]): string[] {
  const verb = { externo: '', entrega: 'entrega ', duplica: 'DUPLICA ', perde: 'PERDE ', prefixo: '(prefixo) ' };
  return trace.map(s => {
    const extra = [s.changes.length ? s.changes.join('; ') : '', s.emitted.length ? `emite ${s.emitted.join(', ')}` : ''].filter(Boolean).join(' · ');
    return `${verb[s.kind]}${s.event}${extra ? ` — ${extra}` : ''}`;
  });
}
