/**
 * Bisimulation reduction of a model, by slices (the "simplify before coding" step).
 * Each slice = setup events (applied in order, with A deliveries made right away) + an alphabet of external events.
 * Each slice's LTS is complete (no cutoff); the whole model usually doesn't fit.
 */
import { analyze, buildLTS, type Analysis, type ModelLTS, type Pair } from './bisim';
import { step, type Config, type Model } from './types';

export interface ReduceSlice {
  setup?: string[];
  events: string[];
}

export interface ReduceOptions<O> {
  /** Regions with business meaning: pairs that only differ outside them are not "suspicious". */
  business: string[];
  /** Observation fields the person sees on screen. */
  screen: (keyof O)[];
  /** Observation fields that are the truth (what they have, pay, lost). */
  truth: (keyof O)[];
}

/** Applies events in order, delivering the asynchronous ones FIFO (the slice's starting state). */
export function fifo<O>(model: Model<O>, c: Config, events: string[]): Config {
  for (const e of events) for (const q = [e]; q.length; ) { const r = step(model, c, q.shift()!); c = r.config; q.push(...r.pending); }
  return c;
}

export function reduceSlice<O extends object>(model: Model<O>, slice: ReduceSlice, opts: ReduceOptions<O>, maxStates = 200_000): { lts: ModelLTS; a: Analysis } {
  const start = fifo(model, model.initial(), slice.setup || []);
  const m = { ...model, initial: () => start, externalEvents: slice.events };
  const lts = buildLTS(m, maxStates);
  return { lts, a: analyze(m, lts, opts) };
}

const cfgText = (c: Config) => Object.entries(c).map(([k, v]) => `${k}=${v}`).join(' ');
const pathText = (p: string[]) => (p.length ? p.join(' → ') : 'start');
const pairLines = (ps: Pair[], max = 5) => ps.slice(0, max).flatMap(p => [
  `    · differ in ${p.differ.join('+')}${p.count > 1 ? ` (${p.count} pairs)` : ''}`,
  `      A: ${cfgText(p.configA)}  ← ${pathText(p.a)}`,
  `      B: ${cfgText(p.configB)}  ← ${pathText(p.b)}`
]).concat(ps.length > max ? [`    … +${ps.length - max} patterns`] : []);

/** Short report of a slice: what the person can never tell apart and where the screen lies. */
export function formatAnalysis(name: string, a: Analysis, ms?: number): string[] {
  const dec = new Map<string, number>();
  for (const p of a.decoding) dec.set(p.differ.join('+'), (dec.get(p.differ.join('+')) || 0) + 1);
  return [
    `## ${name}: ${a.configs} configurations → ${a.classes} classes (screen only: ${a.screenClasses})${ms != null ? ` in ${ms} ms` : ''}`,
    ...(a.nondeterministic ? [`  ⚠ nondeterminism: ${a.nondeterministic}`] : []),
    `  merges: ${a.merges.length ? a.merges.map(m => `${m.region} ${m.states[0]}~${m.states[1]} (${m.pairs})`).join('; ') : 'none'}`,
    `  irrelevant regions: ${a.irrelevantRegions.join(', ') || 'none'}`,
    // merge = two states equivalent in every context; pair in the same class = equivalent only in that context
    `  pairs in the same class (the person can't tell them apart, but the business can): ${a.suspicious.length ? '' : 'none'}`,
    ...pairLines(a.suspicious),
    `  same screen, different truth: ${dec.size ? [...dec].map(([k, n]) => `${k} (${n})`).join('; ') : 'none'}`,
    ...pairLines(a.decoding)
  ];
}
