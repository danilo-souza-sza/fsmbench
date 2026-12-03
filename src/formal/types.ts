/**
 * Generic types of the formal model (Statecharts) and the execution step.
 *
 * Semantics (stable contract for the reduction, exploration and conformance tools):
 * - Config: one state per region. Orthogonal regions react to the SAME event in the same step (broadcast).
 * - Hierarchy: `parent = 'region.STATE'`. The child region is active only while the parent is in that state.
 *   An inactive child always sits in its `initial` (normalized at the end of each micro-step): two configs with
 *   the same meaning have the same hash. On entering the parent, the child starts at `initial`.
 * - Order: regions are processed in declaration order (parent before child). In each region at most ONE
 *   transition fires: the one whose `from` equals the state (or '*') and whose guard is true. Two enabled in the
 *   same region = model defect: `step` throws.
 *   The child is processed after the parent, so it can react in the same micro-step the parent was entered.
 * - Guards read the config from BEFORE the event (snapshot), not the partially updated one.
 * - `S` emissions (same request) are processed right away, FIFO, within the same `step` (each sees the updated
 *   config). `A` emissions are returned in `pending`: the explorer queues them and may delay, reorder, duplicate
 *   or drop each one.
 * - An event with no enabled transition is ignored: same config and empty `fired` (never throws). A late or
 *   repeated external event may arrive in any state.
 */

/** State machine identifier (e.g. '04' from the file `states/04-payment-session.md`). */
export type MachineId = string;
export type Channel = 'S' | 'A';

export interface Region {
  name: string;
  machine: MachineId;
  /** Composite state containing the region: 'region.STATE'. */
  parent?: string;
  states: string[];
  initial: string;
}

/** Global configuration: region name → state. */
export type Config = Record<string, string>;

export interface Emit {
  event: string;
  channel: Channel;
}

export interface Transition {
  /** Traceability to the rows of the machines' Transitions tables, e.g. ['04#2', '05#7']. */
  ids: string[];
  region: string;
  /** Source state, or '*' (any state of the region). */
  from: string;
  to: string;
  event: string;
  guard?: (c: Config) => boolean;
  emits?: Emit[];
}

export interface Invariant {
  /** Invariant identifier (e.g. I1 from INTERACTIONS.md). */
  id: string;
  description: string;
  /** 'quiescent' = check only when no A event is pending in the queue; 'always' = in every state. */
  checkAt: 'always' | 'quiescent';
  /** Exact, or approximate (covers part of the channels). */
  fidelity: 'exact' | 'approximate';
  /** `history` = concatenation of each `step`'s `processed`: only events that fired some transition. */
  holds(c: Config, history: string[]): boolean;
}

/** `O` = what the person sees and has (the observation): finite values only. */
export interface Model<O = Record<string, unknown>> {
  regions: Region[];
  transitions: Transition[];
  /** Events from outside: user, external systems, time and injectable failures. */
  externalEvents: string[];
  initial(): Config;
  observe(c: Config): O;
  invariants: Invariant[];
  /**
   * Machine transitions `NN#id` modeled **by absence**: the event arrives and nothing happens (late, repeated or
   * unsolicited message). The engine ignores events with no enabled transition; these IDs count as covered.
   */
  ignoredIds?: string[];
}

export interface StepResult {
  config: Config;
  /** Fired transitions (external + S chain), in order. Empty = event ignored. */
  fired: Transition[];
  /** Events of the step (the input one and internal S ones) that fired at least one transition. */
  processed: string[];
  /** A emissions, to be queued by the caller. */
  pending: string[];
}

const MAX_MICRO_STEPS = 64;

function isActive(regionsByName: Map<string, Region>, c: Config, ref: string | undefined): boolean {
  if (!ref) return true;
  const dot = ref.indexOf('.');
  const region = ref.slice(0, dot);
  if (c[region] !== ref.slice(dot + 1)) return false;
  return isActive(regionsByName, c, regionsByName.get(region)?.parent);
}

/** Inactive children go back to `initial` (canonical form). */
export function normalize(model: Model<unknown>, c: Config): Config {
  const byName = new Map(model.regions.map(r => [r.name, r]));
  const out = { ...c };
  for (const r of model.regions) if (r.parent && !isActive(byName, out, r.parent)) out[r.name] = r.initial;
  return out;
}

/** One micro-step: broadcasts `event` to all active regions. */
function react(model: Model<unknown>, pre: Config, event: string) {
  const byName = new Map(model.regions.map(r => [r.name, r]));
  const next = { ...pre };
  const fired: Transition[] = [];
  const emits: Emit[] = [];
  for (const r of model.regions) {
    if (!isActive(byName, next, r.parent)) continue;
    const ts = model.transitions.filter(
      t => t.region === r.name && t.event === event && (t.from === '*' || t.from === next[r.name]) && (!t.guard || t.guard(pre))
    );
    if (ts.length > 1) throw new Error(`nondeterministic: ${ts.length} transitions in ${r.name} for ${event} at ${JSON.stringify(pre)}`);
    const t = ts[0];
    if (!t) continue;
    next[r.name] = t.to;
    fired.push(t);
    if (t.emits) emits.push(...t.emits);
  }
  return { config: normalize(model, next), fired, emits };
}

/** Applies an event (and the whole S chain it triggers). Pure. */
export function step(model: Model<unknown>, config: Config, event: string): StepResult {
  let c = config;
  const fired: Transition[] = [];
  const processed: string[] = [];
  const pending: string[] = [];
  const queue = [event];
  for (let n = 0; queue.length; n++) {
    if (n >= MAX_MICRO_STEPS) throw new Error(`endless S chain starting at ${event}`);
    const e = queue.shift()!;
    const r = react(model, c, e);
    if (r.fired.length) processed.push(e);
    c = r.config;
    fired.push(...r.fired);
    for (const em of r.emits) (em.channel === 'S' ? queue : pending).push(em.event);
  }
  return { config: c, fired, processed, pending };
}

/** Events in `candidates` that fire at least one transition in `c`. */
export function enabledEvents(model: Model<unknown>, c: Config, candidates: string[] = model.externalEvents): string[] {
  return candidates.filter(e => react(model, c, e).fired.length > 0);
}
