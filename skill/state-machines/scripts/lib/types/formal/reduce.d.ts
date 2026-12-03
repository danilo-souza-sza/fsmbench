/**
 * Bisimulation reduction of a model, by slices (the "simplify before coding" step).
 * Each slice = setup events (applied in order, with A deliveries made right away) + an alphabet of external events.
 * Each slice's LTS is complete (no cutoff); the whole model usually doesn't fit.
 */
import { type Analysis, type ModelLTS } from './bisim';
import { type Config, type Model } from './types';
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
export declare function fifo<O>(model: Model<O>, c: Config, events: string[]): Config;
export declare function reduceSlice<O extends object>(model: Model<O>, slice: ReduceSlice, opts: ReduceOptions<O>, maxStates?: number): {
    lts: ModelLTS;
    a: Analysis;
};
/** Short report of a slice: what the person can never tell apart and where the screen lies. */
export declare function formatAnalysis(name: string, a: Analysis, ms?: number): string[];
