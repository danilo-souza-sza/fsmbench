/**
 * Step-by-step replay of ONE run, for a person to look at: a divergence script (conformance) or a violation trace
 * (model checking). `replay` re-runs it on the model (and on the code, when a driver is given) and records, after
 * every step, the state of each region, the transitions fired, the messages still to be delivered and the observed
 * fields of the model next to the code's. `replayHtml` turns that into one self-contained HTML file (no server, no
 * dependency) with back/forward buttons.
 */
import type { Config, Model } from '../formal/types';
import type { TraceStep } from '../formal/explore';
import type { Driver } from './driver';
type Kind = TraceStep['kind'];
export interface ReplayStep {
    kind: Kind;
    event: string;
    /** 'NN#id region: from → to' of each transition fired (empty = the event was ignored). */
    fired: string[];
    config: Config;
    /** A messages this step asked for. */
    emitted: string[];
    /** A delivery of a message nobody was waiting for: repeated, or never requested. */
    unsolicited: boolean;
    /** A messages requested and not delivered yet, after this step. */
    pending: string[];
    model: Record<string, string>;
    /** What the code shows after the same step (conformance only). */
    code?: Record<string, string>;
    /** Fields where model and code differ at this step. */
    differs: string[];
}
export interface Replay {
    regions: {
        name: string;
        machine: string;
        states: string[];
    }[];
    initial: Config;
    steps: ReplayStep[];
    error?: string;
}
/**
 * `run` = a conformance script (`'event'`, `'>delivered event'`) or a model-checking trace. With `driver`, the same
 * script runs on the code and each step carries its observation; only conformance scripts can run on the code.
 */
export declare function replay<O>(model: Model<O>, run: string[] | TraceStep[], abstractModel: (c: Config) => Record<string, string>, driver?: Driver): Promise<Replay>;
/**
 * One HTML file. The whole run is drawn as a timing diagram, the way a test bench shows signals: one column per
 * step, one lane per region that changes, a line per message from the step that asked for it to the step that
 * delivered it, and what the person sees (model next to code). What is wrong is in red: the step where model and code
 * differ, a message that never arrives, a delivery nobody was waiting for.
 *  - `problem`: the sentence shown on top (e.g. the broken rule); without it the page writes one from the first
 *    difference between model and code.
 *  - `labels`: plain words for the model's names, which are short codes a reader cannot guess. Keys: a region, event
 *    or field name (`d1`), one value of it (`d1=DELIVERED`), or a value wherever it appears (`*=NO`). The page shows
 *    the label and keeps the model's name in the tooltip and in the step detail.
 */
export declare function replayHtml(title: string, r: Replay, opts?: {
    problem?: string;
    labels?: Record<string, string>;
}): string;
export {};
