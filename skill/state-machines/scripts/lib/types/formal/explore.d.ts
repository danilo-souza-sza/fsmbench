/**
 * Model checking by explicit state exploration (BFS) over a `Model` from ./types.ts.
 *
 * Explored state = (config, queue of A events in flight, projected history, number of external events used).
 * GALS semantics: `step` applies the event and the S chain right away; A emissions go into the queue. At each step
 * the explorer nondeterministically chooses to:
 * - deliver ANY pending event (out of order: the queue is a multiset);
 * - duplicate a pending one (at most once per event: the original and the copy are marked);
 * - drop a pending one (only those `canDrop` allows);
 * - have the environment generate an external event of the scenario (only those that fire some transition).
 * `always` invariants are checked in every state; `quiescent` ones only with an empty queue. BFS: the first state
 * violating an invariant gives the shortest counterexample (in steps, after the `setup` prefix).
 */
import { type Config, type Model } from './types';
export interface Scenario {
    name: string;
    description: string;
    /** Deterministic prefix: each event followed by delivery of all A events in FIFO order (no faults). */
    setup?: string[];
    /** External events the environment may generate in this scenario. */
    alphabet: string[];
    /** Maximum number of external events after the prefix. */
    maxExternal: number;
}
export interface Faults {
    name: string;
    /** An A event may be duplicated (once). */
    canDuplicate: (event: string) => boolean;
    /** An A event may be dropped. */
    canDrop: (event: string) => boolean;
}
export interface Limits {
    /** Maximum steps (external + deliveries + duplications + drops) after the prefix. */
    maxDepth: number;
    /** Maximum A events in flight; a successor above it is pruned (counted in `pruned`). */
    maxQueue: number;
    /** State cap per scenario (memory guard); when reached, `truncated` = true. */
    maxStates: number;
}
export interface ExploreOptions extends Limits {
    faults: Faults;
    /** Effective events the invariants read from history; the rest is discarded (and consecutive repeats merged). */
    historyEvents: Set<string>;
    /** Counterexamples with distinct causes per invariant (default 1: only the shortest). */
    maxPerInvariant?: number;
}
export interface TraceStep {
    /** 'external' | 'deliver' | 'duplicate' | 'drop' | 'setup' */
    kind: 'external' | 'deliver' | 'duplicate' | 'drop' | 'setup';
    event: string;
    /** Regions that changed: 'region: A→B'. */
    changes: string[];
    /** A events emitted in this step. */
    emitted: string[];
}
export interface Violation {
    invariant: string;
    /** Steps after the prefix. */
    length: number;
    /** External events and faults on the path ('external x', 'drop y', 'duplicate z'). */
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
    /** Model external events outside this scenario's alphabet and setup (the scenario doesn't visit them). */
    outsideAlphabet: string[];
}
export declare function explore<O>(model: Model<O>, scenario: Scenario, opts: ExploreOptions): ExploreResult;
/** Counterexample, one line per step. */
export declare function formatTrace(trace: TraceStep[]): string[];
