/**
 * Bisimulation reduction of the formal model (use: `fsmbench reduce`, `reduceSlice`; verdicts in the skill's references/4).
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
import { type Config, type Model } from './types';
export declare const TAU = "\u03C4";
export interface LTS {
    /** Observable label of each state (canonical string). */
    label: string[];
    /** Edges of each state: [action, target]. Action `TAU` = silent. */
    out: [string, number][][];
}
/** States reachable by τ* from each state (including itself). */
export declare function tauClosure(lts: LTS): number[][];
/**
 * Signature-based partition refinement. `weak=false`: strong bisimulation (τ is an ordinary action).
 * `weak=true`: s ≈ t iff same label and every s =a⇒ s' (τ* a τ*, or τ* for a=τ) has t =a⇒ t' with s' ≈ t'.
 * Returns each state's class (0..k-1, in order of first occurrence).
 */
export declare function bisimulation(lts: LTS, weak?: boolean): number[];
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
export declare function makeSettle<O>(model: Model<O>): {
    settle: (c: Config, e: string, k?: string) => Config[] | null;
    ckey: (c: Config) => string;
    stats: {
        maxPending: number;
    };
};
export declare function buildLTS<O>(model: Model<O>, maxStates?: number): ModelLTS;
/** External events of the shortest path to the state (A events are delivered between them). */
export declare function pathTo(lts: ModelLTS, s: number): string[];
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
export declare function pairsWithin(lts: ModelLTS, cls: number[], fields: string[], value: (i: number, f: string) => unknown, tag?: (i: number) => string): Pair[];
export interface Analysis {
    configs: number;
    edges: number;
    nondeterministic: number;
    maxPending: number;
    observations: number;
    classes: number;
    /** Merges of a region's states: every swap x↔y between reachable configs lands in the same class. */
    merges: {
        region: string;
        states: [string, string];
        pairs: number;
    }[];
    /** Regions whose states can all be merged with each other. */
    irrelevantRegions: string[];
    /** Same class (full observation), different business regions. */
    suspicious: Pair[];
    /** Screen only (`screen`): classes where the truth (`truth` fields) differs = wrongly decoded output. */
    screenClasses: number;
    decoding: (Pair & {
        screen: string;
    })[];
}
export declare function labelLTS<O>(lts: ModelLTS, observe: (c: Config) => O): LTS;
export declare function analyze<O extends object>(model: Model<O>, lts: ModelLTS, opts: {
    business: string[];
    screen: (keyof O)[];
    truth: (keyof O)[];
}): Analysis;
/**
 * Searches `model` (usually the full one) for a sequence of up to `maxDepth` external events giving different
 * observations from `a` and from `b` (breadth-first over pairs, A events delivered between actions).
 * `null` = nothing distinguishes them up to that depth. Nondeterministic step: compares the sets of observations and
 * only continues when both sides have a single target.
 */
export declare function distinguish<O>(model: Model<O>, a: Config, b: Config, maxDepth: number, project?: (o: O) => unknown): {
    by: string[] | null;
    pairs: number;
};
