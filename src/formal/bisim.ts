/**
 * Redução por bissimulação do modelo formal (uso: `maquinas reduce`, `reduceSlice`; veredito em references/4 da skill).
 *
 * - LTS quiescente: estado = config sem evento A pendente. Ação = evento externo (o mundo pode mandá-lo sempre;
 *   evento ignorado = laço). `s --e--> s'` para TODA config quiescente `s'` alcançável depois de `step(s, e)`
 *   entregando os A pendentes em qualquer ordem (canal A entregue em algum momento; perda e atraso entre ações
 *   do usuário são tema do explorador). Como as entregas (τ) ficam dentro da ação, o LTS não tem τ: a
 *   bissimulação forte dele é a bissimulação fraca do LTS completo comparada nos pontos quiescentes.
 * - Rótulo = `observe(config)` (ou uma projeção dela). Equivalência por refinamento de partições por assinatura
 *   (Kanellakis–Smolka). `bisimulation(lts, true)` também calcula a fraca (τ* a τ*) para LTS com τ.
 *
 * Uso direto: `buildLTS(model)` + `analyze(model, lts, opts)`, ou `reduceSlice` (fatias).
 */
import { step, type Config, type Model, type StepResult } from './types';

export const TAU = 'τ';

export interface LTS {
  /** Rótulo observável de cada estado (string canônica). */
  label: string[];
  /** Arestas de cada estado: [ação, destino]. Ação `TAU` = silenciosa. */
  out: [string, number][][];
}

/** Estados alcançáveis por τ* a partir de cada estado (inclui o próprio). */
export function tauClosure(lts: LTS): number[][] {
  return lts.out.map((_, s) => {
    const seen = new Set([s]);
    const stack = [s];
    while (stack.length) {
      const u = stack.pop()!;
      for (const [a, v] of lts.out[u]) if (a === TAU && !seen.has(v)) seen.add(v), stack.push(v);
    }
    return [...seen];
  });
}

/**
 * Refinamento de partições por assinatura. `weak=false`: bissimulação forte (τ é uma ação comum).
 * `weak=true`: s ≈ t sse mesmo rótulo e todo s =a⇒ s' (τ* a τ*, ou τ* para a=τ) tem t =a⇒ t' com s' ≈ t'.
 * Devolve a classe de cada estado (0..k-1, na ordem da primeira ocorrência).
 */
export function bisimulation(lts: LTS, weak = true): number[] {
  const n = lts.label.length;
  const clo = weak ? tauClosure(lts) : null;
  let block = renumber(lts.label);
  let count = countOf(block);
  for (;;) {
    // Blocos alcançáveis por τ* a partir de cada estado (fraca) ou o próprio bloco (forte)
    const after = weak ? clo!.map(c => [...new Set(c.map(v => block[v]))]) : block.map(b => [b]);
    const sigs: string[] = new Array(n);
    for (let s = 0; s < n; s++) {
      const moves = new Set<string>();
      for (const u of weak ? clo![s] : [s]) {
        if (weak) moves.add(`${TAU}:${block[u]}`);
        for (const [a, v] of lts.out[u]) {
          if (weak && a === TAU) continue;
          for (const b of after[v]) moves.add(`${a}:${b}`);
        }
      }
      sigs[s] = `${block[s]}|${[...moves].sort().join(',')}`;
    }
    const next = renumber(sigs);
    const nextCount = countOf(next);
    if (nextCount === count) return next; // a assinatura inclui o bloco atual: só divide; mesmo nº = estável
    block = next;
    count = nextCount;
  }
}

function renumber(keys: string[]): number[] {
  const ids = new Map<string, number>();
  return keys.map(k => (ids.has(k) ? ids.get(k)! : (ids.set(k, ids.size), ids.size - 1)));
}
const countOf = (block: number[]) => block.reduce((m, b) => Math.max(m, b + 1), 0);

// ---------------------------------------------------------------------------------------------------------
// LTS quiescente do modelo
// ---------------------------------------------------------------------------------------------------------
export interface ModelLTS {
  configs: Config[];
  out: [string, number][][];
  /** Predecessor no BFS (caminho mais curto desde a config inicial): [estado, evento externo]. */
  parent: ([number, string] | null)[];
  depth: number[];
  /** Ações externas cujo resultado depende da ordem de entrega dos A (mais de um destino). */
  nondeterministic: number;
  /** Maior conjunto de eventos A em trânsito visto entre duas ações externas. */
  maxPending: number;
  truncated: boolean;
}

/** `settle(c, e)`: configs quiescentes depois de `e`, com os A entregues em qualquer ordem; `null` = laço. */
export function makeSettle<O>(model: Model<O>) {
  const names = model.regions.map(r => r.name);
  const ckey = (c: Config) => names.map(r => c[r]).join(',');
  // Eventos A sem nenhuma transição (ex.: stripe.charge.refunded, só log) não mudam nada: não entram na fila
  const live = new Set(model.transitions.map(t => t.event));
  // Pré-filtro do laço: nenhuma transição do evento sai do estado atual da sua região → `step` não muda nada
  const byEvent = new Map<string, { region: string; from: string }[]>();
  for (const t of model.transitions) byEvent.set(t.event, [...(byEvent.get(t.event) || []), t]);
  // Velocidade: `step` filtra todas as transições a cada micro-passo; damos a ele só as do evento e da cadeia S
  // que ele pode disparar (mesma semântica: transições de outros eventos nunca casam).
  const sub = new Map<string, Model<O>>();
  const subModel = (e: string) => {
    let m = sub.get(e);
    if (!m) {
      const evs = new Set([e]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const t of model.transitions)
          if (evs.has(t.event)) for (const em of t.emits || []) if (em.channel === 'S' && !evs.has(em.event)) evs.add(em.event), (grew = true);
      }
      sub.set(e, (m = { ...model, transitions: model.transitions.filter(t => evs.has(t.event)) }));
    }
    return m;
  };
  const memo = new Map<string, StepResult>();
  const stepMemo = (c: Config, k: string, e: string) => {
    const mk = `${k}#${e}`;
    let r = memo.get(mk);
    if (!r) {
      if (memo.size > 200_000) memo.clear(); // shortcut: cache simples por lote; LRU se a memória apertar
      memo.set(mk, (r = step(subModel(e), c, e)));
    }
    return r;
  };

  /** Configs quiescentes alcançáveis depois de `e`, entregando os A pendentes em qualquer ordem. */
  const stats = { maxPending: 0 };
  const settle = (c: Config, e: string, k = ckey(c)): Config[] | null => {
    if (!byEvent.get(e)?.some(t => t.from === '*' || t.from === c[t.region])) return null;
    const r0 = stepMemo(c, k, e);
    if (!r0.fired.length) return null;
    const results = new Map<string, Config>();
    const seen = new Set<string>();
    const stack: [Config, string[]][] = [[r0.config, [...new Set(r0.pending.filter(x => live.has(x)))].sort()]];
    while (stack.length) {
      const [cfg, pending] = stack.pop()!;
      const kk = ckey(cfg);
      const nk = `${kk}|${pending.join(',')}`;
      if (seen.has(nk)) continue;
      seen.add(nk);
      stats.maxPending = Math.max(stats.maxPending, pending.length);
      if (!pending.length) {
        results.set(kk, cfg);
        continue;
      }
      // Pendentes como conjunto: a redução supõe que entrega repetida não tem efeito (o consumidor deduplica).
      // Duplicação e perda são cobertas pelo explorador (`explore.ts`, modos de falha), não por esta redução.
      for (const x of pending) {
        const r = stepMemo(cfg, kk, x);
        stack.push([r.config, [...new Set([...pending.filter(y => y !== x), ...r.pending.filter(y => live.has(y))])].sort()]);
      }
    }
    return [...results.values()];
  };
  return { settle, ckey, stats };
}

export function buildLTS<O>(model: Model<O>, maxStates = 100_000): ModelLTS {
  const { settle, ckey, stats } = makeSettle(model);
  const configs: Config[] = [];
  const index = new Map<string, number>();
  const parent: ([number, string] | null)[] = [];
  const depth: number[] = [];
  const out: [string, number][][] = [];
  let truncated = false;
  let nondeterministic = 0;
  const add = (c: Config, from: [number, string] | null) => {
    const k = ckey(c);
    let i = index.get(k);
    if (i === undefined) {
      if (configs.length >= maxStates) return (truncated = true), -1;
      i = configs.length;
      index.set(k, i);
      configs.push(c);
      parent.push(from);
      depth.push(from ? depth[from[0]] + 1 : 0);
      out.push([]);
    }
    return i;
  };
  add(model.initial(), null);
  for (let i = 0; i < configs.length; i++) {
    if (process.env.BISIM_PROGRESS && i % 10_000 === 0) console.error(`bisim: ${i}/${configs.length} (prof. ${depth[i]})`);
    const c = configs[i];
    const k = ckey(c);
    for (const e of model.externalEvents) {
      const next = settle(c, e, k);
      if (!next) {
        out[i].push([e, i]);
        continue;
      }
      if (next.length > 1) nondeterministic++;
      for (const n of next) {
        const j = add(n, [i, e]);
        if (j >= 0) out[i].push([e, j]);
      }
    }
  }
  return { configs, out, parent, depth, nondeterministic, maxPending: stats.maxPending, truncated };
}

/** Eventos externos do caminho mais curto até o estado (os A são entregues entre eles). */
export function pathTo(lts: ModelLTS, s: number): string[] {
  const path: string[] = [];
  for (let p = lts.parent[s]; p; p = lts.parent[p[0]]) path.unshift(p[1]);
  return path;
}

// ---------------------------------------------------------------------------------------------------------
// Análise
// ---------------------------------------------------------------------------------------------------------
export interface Pair {
  /** O que difere entre os dois (regiões do modelo ou campos da observação). */
  differ: string[];
  /** Quantos pares (distintos no que difere) caem neste padrão. */
  count: number;
  a: string[];
  b: string[];
  configA: Config;
  configB: Config;
}

/** Classes com membros que diferem em `field`: por padrão de diferença, o par de caminho mais curto. */
export function pairsWithin(
  lts: ModelLTS, cls: number[], fields: string[], value: (i: number, f: string) => unknown, tag: (i: number) => string = () => ''
): Pair[] {
  const byClass = new Map<number, Map<string, number>>(); // classe → valores dos campos → representante mais raso
  cls.forEach((k, i) => {
    const vk = JSON.stringify(fields.map(f => value(i, f)));
    const m = byClass.get(k) || byClass.set(k, new Map()).get(k)!;
    const cur = m.get(vk);
    if (cur === undefined || lts.depth[i] < lts.depth[cur]) m.set(vk, i);
  });
  const best = new Map<string, Pair & { cost: number }>();
  for (const m of byClass.values()) {
    const reps = [...m.values()];
    for (let x = 0; x < reps.length; x++)
      for (let y = x + 1; y < reps.length; y++) {
        const [i, j] = [reps[x], reps[y]];
        const differ = fields.filter(f => value(i, f) !== value(j, f));
        const key = `${tag(i)}|${differ.join('+')}`;
        const cost = lts.depth[i] + lts.depth[j];
        const cur = best.get(key);
        if (cur && cost >= cur.cost) {
          cur.count++;
          continue;
        }
        best.set(key, { differ, count: (cur?.count || 0) + 1, cost, a: pathTo(lts, i), b: pathTo(lts, j), configA: lts.configs[i], configB: lts.configs[j] });
      }
  }
  return [...best.values()].sort((u, v) => u.cost - v.cost).map(({ cost: _cost, ...p }) => p);
}

export interface Analysis {
  configs: number;
  edges: number;
  nondeterministic: number;
  maxPending: number;
  observations: number;
  classes: number;
  /** Fusões de estados de uma região: toda troca x↔y entre configs alcançáveis cai na mesma classe. */
  merges: { region: string; states: [string, string]; pairs: number }[];
  /** Regiões cujos estados são todos fundíveis entre si. */
  irrelevantRegions: string[];
  /** Mesma classe (observação completa), regiões de negócio diferentes. */
  suspicious: Pair[];
  /** Só a tela (`screen`): classes onde a verdade (campos de `truth`) difere = saída decodificada errada. */
  screenClasses: number;
  decoding: (Pair & { mensagem: string })[];
}

export function labelLTS<O>(lts: ModelLTS, observe: (c: Config) => O): LTS {
  return { out: lts.out, label: lts.configs.map(c => JSON.stringify(observe(c))) };
}

export function analyze<O extends object>(
  model: Model<O>,
  lts: ModelLTS,
  opts: { business: string[]; screen: (keyof O)[]; truth: (keyof O)[] }
): Analysis {
  // Corte no BFS deixa estados sem todas as arestas: a partição sairia errada
  if (lts.truncated) throw new Error('LTS truncado: aumente maxStates ou restrinja os eventos externos');
  const full = labelLTS(lts, model.observe);
  const cls = bisimulation(full, false); // sem τ: forte = fraca (ver cabeçalho)
  const names = model.regions.map(r => r.name);

  const merges: Analysis['merges'] = [];
  const irrelevantRegions: string[] = [];
  for (const r of model.regions) {
    // Configs iguais fora de `r` → mapa estado de r → classe; o par (x, y) funde se concorda em todo grupo
    const groups = new Map<string, Map<string, number>>();
    lts.configs.forEach((c, i) => {
      const k = names.map(n => (n === r.name ? '' : c[n])).join(',');
      (groups.get(k) || groups.set(k, new Map()).get(k)!).set(c[r.name], cls[i]);
    });
    let all = true;
    for (let x = 0; x < r.states.length; x++)
      for (let y = x + 1; y < r.states.length; y++) {
        let pairs = 0;
        let ok = true;
        for (const g of groups.values()) {
          const [a, b] = [g.get(r.states[x]), g.get(r.states[y])];
          if (a === undefined || b === undefined) continue;
          pairs++;
          if (a !== b) { ok = false; break; }
        }
        if (ok && pairs) merges.push({ region: r.name, states: [r.states[x], r.states[y]], pairs });
        else all = false;
      }
    if (all) irrelevantRegions.push(r.name);
  }

  const suspicious = pairsWithin(lts, cls, opts.business, (i, f) => lts.configs[i][f]);

  const obs = lts.configs.map(c => model.observe(c));
  const screenLts = labelLTS(lts, c => {
    const o = model.observe(c);
    return opts.screen.map(f => o[f]);
  });
  const scls = bisimulation(screenLts, false);
  const msg = (i: number) => String((obs[i] as Record<string, unknown>).mensagem);
  const decoding = pairsWithin(lts, scls, opts.truth as string[], (i, f) => obs[i][f as keyof O], msg).map(p => ({
    ...p,
    mensagem: String((model.observe(p.configA) as Record<string, unknown>).mensagem)
  }));

  return {
    configs: lts.configs.length,
    edges: lts.out.reduce((s, o) => s + o.length, 0),
    nondeterministic: lts.nondeterministic,
    maxPending: lts.maxPending,
    observations: new Set(full.label).size,
    classes: countOf(cls),
    merges,
    irrelevantRegions,
    suspicious,
    screenClasses: countOf(scls),
    decoding
  };
}

/**
 * Procura, no modelo `model` (em geral o completo), uma sequência de até `maxDepth` eventos externos que dê
 * observações diferentes partindo de `a` e de `b` (busca em largura sobre pares, A entregues entre as ações).
 * `null` = nada distingue até essa profundidade. Passo não determinístico: compara os conjuntos de observações e
 * só segue quando os dois lados têm um destino.
 */
export function distinguish<O>(
  model: Model<O>, a: Config, b: Config, maxDepth: number, project: (o: O) => unknown = o => o
): { by: string[] | null; pairs: number } {
  const { settle, ckey } = makeSettle(model);
  const see = (c: Config) => JSON.stringify(project(model.observe(c)));
  if (see(a) !== see(b)) return { by: [], pairs: 1 };
  const seen = new Set([`${ckey(a)}|${ckey(b)}`]);
  let level: [Config, Config, string[]][] = [[a, b, []]];
  for (let d = 0; d < maxDepth && level.length; d++) {
    const next: typeof level = [];
    for (const [x, y, path] of level)
      for (const e of model.externalEvents) {
        const xs = settle(x, e) || [x];
        const ys = settle(y, e) || [y];
        const ox = new Set(xs.map(see));
        const oy = new Set(ys.map(see));
        if (ox.size !== oy.size || [...ox].some(o => !oy.has(o))) return { by: [...path, e], pairs: seen.size };
        if (xs.length !== 1 || ys.length !== 1) continue;
        const k = `${ckey(xs[0])}|${ckey(ys[0])}`;
        if (!seen.has(k)) seen.add(k), next.push([xs[0], ys[0], [...path, e]]);
      }
    level = next;
  }
  return { by: null, pairs: seen.size };
}
