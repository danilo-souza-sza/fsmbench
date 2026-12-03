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
/** Inactive children go back to `initial` (canonical form). */
export declare function normalize(model: Model<unknown>, c: Config): Config;
/** Applies an event (and the whole S chain it triggers). Pure. */
export declare function step(model: Model<unknown>, config: Config, event: string): StepResult;
/** Events in `candidates` that fire at least one transition in `c`. */
export declare function enabledEvents(model: Model<unknown>, c: Config, candidates?: string[]): string[];
