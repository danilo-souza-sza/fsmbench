import { type Config, type Model } from '../formal/types';
export interface Driver {
    reset(): Promise<void>;
    apply(event: string): Promise<void>;
    observe(): Promise<Record<string, string>>;
    close(): Promise<void>;
    /**
     * Optional fast path: reset, then apply each event and observe after each one, in a single round trip.
     * Returns the observations; when an event throws, `error` and the observations before it.
     */
    runScript?(events: string[]): Promise<{
        states: Record<string, string>[];
        error?: string;
    }>;
}
/** External-process driver (e.g. `python3 -m my_driver`), with a timeout per request. */
export declare class ProcessDriver implements Driver {
    private proc;
    private buffer;
    private waiting;
    private stderr;
    constructor(command: string, args: string[], opts?: {
        cwd?: string;
        env?: NodeJS.ProcessEnv;
        timeoutMs?: number;
    });
    private timeoutMs;
    /** `timeoutMs` is per step: a whole-script request (`run`) gets it once per event. */
    private raw;
    private request;
    reset(): Promise<void>;
    apply(event: string): Promise<void>;
    observe(): Promise<Record<string, string>>;
    /** One round trip per script (the driver's `run` command); falls back to step by step if the driver is older. */
    runScript(events: string[]): Promise<{
        states: Record<string, string>[];
        error?: string;
    }>;
    private noRun;
    close(): Promise<void>;
}
/** Deterministic pseudo-random generator (mulberry32): the same `seed` reproduces the same script. */
export declare function rng(seed: number): () => number;
export interface ScriptOptions {
    runs: number;
    depth: number;
    seed?: number;
    /** Probability of delivering a pending message instead of an external event (default 0.5). */
    deliver?: number;
    /** Repeated delivery of the same message (duplication) — the model must handle the repetition. */
    duplicate?: number;
    /** A pending message dropped (loss). */
    lose?: number;
    /**
     * Messages that arrive **without anyone asking** (forged webhook, action taken directly in the external system's
     * dashboard, redelivery from another day). Without this, scripts only deliver what the model emitted, and the
     * code's guard for unexpected messages is never tested (trust boundary).
     */
    unsolicited?: {
        events: string[];
        probability: number;
    };
    /**
     * Alphabet events drawn only when the model accepts them (e.g. a ghost event choosing the scenario, like "the card
     * will be declined"). The others are drawn in any state: the model ignores what isn't enabled and the code must
     * ignore it too — that is a test as well (the person cancels something already finished).
     */
    onlyWhenEnabled?: string[];
}
/**
 * Random scripts: at each step, an external event from the alphabet (in any state, except `onlyWhenEnabled`) or the
 * delivery of a pending message, in any order (with optional repetition, loss and unsolicited messages).
 * Deliveries show up as `>event`. An alphabet event outside `model.externalEvents` is an error (typo).
 */
export declare function randomScripts<O>(model: Model<O>, alphabet: string[], opts: ScriptOptions): string[][];
/**
 * Which model transitions the scripts fire (replayed on the model), and the ones that never did: report it next to
 * the conformance result. A transition that never fires was never compared with the code. (Stopping early once
 * coverage looks saturated was measured and rejected: rare transitions show up late, so it lost coverage.)
 */
export declare function scriptCoverage<O>(model: Model<O>, scripts: string[][]): {
    fired: number;
    total: number;
    uncovered: string[];
};
export interface Divergence {
    script: string[];
    at: number;
    event: string;
    field: string;
    model: string;
    code: string;
}
export interface ConformOptions {
    /**
     * Divergence of a known defect (FINDINGS). When it matches, the (shrunk) script is passed to `onKnown` and
     * conformance moves on to the next script — the known defect doesn't hide the others. Match the exact symptom
     * (field + values), not just the field.
     */
    known?: (d: Divergence) => boolean;
    onKnown?: (d: Divergence) => void;
    /** Shrinks the divergence's script to the minimum that still diverges the same way (default: yes). */
    shrink?: boolean;
}
/**
 * Removes exact duplicates and scripts that are a prefix of another one: every step of a prefix is compared while the
 * longer script runs, so nothing is lost.
 */
export declare function uniqueScripts(scripts: string[][]): string[][];
/**
 * Applies each script to the model and to the code and compares the abstract-state `fields` after every step.
 * `abstractModel` translates the model config into the same fields the driver returns from `observe`.
 * Returns the first divergence (in script order) that isn't a known defect, with the script shrunk to the minimum.
 *
 * Speed, same verdicts: duplicate scripts and prefixes of other scripts are skipped; drivers with `runScript` (the
 * Python driver) take a whole script per round trip; with several drivers (`[d1, d2, ...]`, one process each) the
 * scripts run in parallel — only when each driver has its own state (in memory, its own file or database). Drivers
 * sharing a sqlite file, a directory or a warehouse dataset race each other: pass one driver.
 */
export declare function conform<O>(model: Model<O>, driver: Driver | Driver[], scripts: string[][], abstractModel: (c: Config) => Record<string, string>, fields: string[], opts?: ConformOptions): Promise<Divergence | null>;
export declare function formatDivergence(d: Divergence): string;
