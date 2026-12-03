/**
 * Bisimulation reduction of the formal model (use: `machines reduce`, `reduceSlice`; verdicts in the skill's references/4).
 *
 * - Quiescent LTS: state = config with no pending A event. Action = external event (the world may always send it;
 *   ignored event = self-loop). `s --e--> s'` for EVERY quiescent config `s'` reachable after `step(s, e)` delivering
 *   the pending A events in any order (an A channel is delivered eventually; loss and delay between user actions are
 *   the explorer's job). Since deliveries (τ) stay inside the action, the LTS has no τ: its strong bisimulation is the
 *   weak bisimulation of the full LTS compared at quiescent points.
 * - Label = `observe(config)` (or a projection of it). Equivalence by signature-based partition refinement
 *   (Kanellakis–Smolka). `bisimulation(lts, true)` also computes the weak one (τ* a τ*) for LTSs with τ.
 *
 * Direct use: `buildLTS(model)` + `analyze(model, lts, opts)`, or `reduceSlice` (slices).
 */
import { step, type Config, type Model, type StepResult } from './types';

export const TAU = 'τ';

export interface LTS {
  /** Observable label of each state (canonical string). */
  label: string[];
  /** Edges of each state: [action, target]. Action `TAU` = silent. */
  out: [string, number][][];
}

/** States reachable by τ* from each state (including itself). */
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
 * Signature-based partition refinement. `weak=false`: strong bisimulation (τ is an ordinary action).
 * `weak=true`: s ≈ t iff same label and every s =a⇒ s' (τ* a τ*, or τ* for a=τ) has t =a⇒ t' with s' ≈ t'.
 * Returns each state's class (0..k-1, in order of first occurrence).
 */
export function bisimulation(lts: LTS, weak = true): number[] {
  const n = lts.label.length;
  const clo = weak ? tauClosure(lts) : null;
  let block = renumber(lts.label);
  let count = countOf(block);
  for (;;) {
    // Blocks reachable by τ* from each state (weak) or the block itself (strong)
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
    if (nextCount === count) return next; // the signature includes the current block: it only splits; same count = stable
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
// Quiescent LTS of the model
// ---------------------------------------------------------------------------------------------------------
export interface ModelLTS {
  configs: Config[];
  out: [string, number][][];
  /** Predecessor in the BFS (shortest path from the initial config): [state, external event]. */
  parent: ([number, string] | null)[];
  depth: number[];
  /** External actions whose result depends on the delivery order of A events (more than one target). */
  nondeterministic: number;
  /** Largest set of A events in flight seen between two external actions. */
  maxPending: number;
  truncated: boolean;
}

/** `settle(c, e)`: quiescent configs after `e`, with A events delivered in any order; `null` = self-loop. */
export function makeSettle<O>(model: Model<O>) {
  const names = model.regions.map(r => r.name);
  const ckey = (c: Config) => names.map(r => c[r]).join(',');
  // A events with no transition at all (e.g. log-only ones) change nothing: they don't enter the queue
  const live = new Set(model.transitions.map(t => t.event));
  // Self-loop pre-filter: no transition of the event leaves its region's current state → `step` changes nothing
  const byEvent = new Map<string, { region: string; from: string }[]>();
  for (const t of model.transitions) byEvent.set(t.event, [...(byEvent.get(t.event) || []), t]);
  // Speed: `step` filters all transitions at each micro-step; we hand it only those of the event and of the S chain
  // it can trigger (same semantics: transitions of other events never match).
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
      if (memo.size > 200_000) memo.clear(); // shortcut: simple per-batch cache; switch to LRU if memory gets tight
      memo.set(mk, (r = step(subModel(e), c, e)));
    }
    return r;
  };

  /** Quiescent configs reachable after `e`, delivering the pending A events in any order. */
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
      // Pending as a set: the reduction assumes a repeated delivery has no effect (the consumer deduplicates).
      // Duplication and loss are covered by the explorer (`explore.ts`, fault modes), not by this reduction.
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

/** External events of the shortest path to the state (A events are delivered between them). */
export function pathTo(lts: ModelLTS, s: number): string[] {
  const path: string[] = [];
  for (let p = lts.parent[s]; p; p = lts.parent[p[0]]) path.unshift(p[1]);
  return path;
}

// ---------------------------------------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------------------------------------
export interface Pair {
  /** What differs between the two (model regions or observation fields). */
  differ: string[];
  /** How many pairs (distinct in what differs) fall in this pattern. */
  count: number;
  a: string[];
  b: string[];
  configA: Config;
  configB: Config;
}

/** Classes with members differing in `field`: per difference pattern, the pair with the shortest path. */
export function pairsWithin(
  lts: ModelLTS, cls: number[], fields: string[], value: (i: number, f: string) => unknown, tag: (i: number) => string = () => ''
): Pair[] {
  const byClass = new Map<number, Map<string, number>>(); // class → field values → shallowest representative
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
  /** Merges of a region's states: every swap x↔y between reachable configs lands in the same class. */
  merges: { region: string; states: [string, string]; pairs: number }[];
  /** Regions whose states can all be merged with each other. */
  irrelevantRegions: string[];
  /** Same class (full observation), different business regions. */
  suspicious: Pair[];
  /** Screen only (`screen`): classes where the truth (`truth` fields) differs = wrongly decoded output. */
  screenClasses: number;
  decoding: (Pair & { screen: string })[];
}

export function labelLTS<O>(lts: ModelLTS, observe: (c: Config) => O): LTS {
  return { out: lts.out, label: lts.configs.map(c => JSON.stringify(observe(c))) };
}

export function analyze<O extends object>(
  model: Model<O>,
  lts: ModelLTS,
  opts: { business: string[]; screen: (keyof O)[]; truth: (keyof O)[] }
): Analysis {
  // A BFS cutoff leaves states without all their edges: the partition would be wrong
  if (lts.truncated) throw new Error('LTS truncated: raise maxStates or restrict the external events');
  const full = labelLTS(lts, model.observe);
  const cls = bisimulation(full, false); // no τ: strong = weak (see header)
  const names = model.regions.map(r => r.name);

  const merges: Analysis['merges'] = [];
  const irrelevantRegions: string[] = [];
  for (const r of model.regions) {
    // Configs equal outside `r` → map r's state → class; the pair (x, y) merges if it agrees in every group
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
  // one pattern per screen: the same truth difference behind two different screens is two findings
  const screenOf = (o: O) => opts.screen.map(f => String(o[f])).join(' | ');
  const decoding = pairsWithin(lts, scls, opts.truth as string[], (i, f) => obs[i][f as keyof O], i => screenOf(obs[i])).map(p => ({
    ...p,
    screen: screenOf(model.observe(p.configA))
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
 * Searches `model` (usually the full one) for a sequence of up to `maxDepth` external events giving different
 * observations from `a` and from `b` (breadth-first over pairs, A events delivered between actions).
 * `null` = nothing distinguishes them up to that depth. Nondeterministic step: compares the sets of observations and
 * only continues when both sides have a single target.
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
