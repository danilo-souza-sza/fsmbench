/** Helpers for writing short models: regions, transitions, guards and S/A emissions. */
import type { Config, Emit, Region, Transition } from './types';
export declare const region: (name: string, machine: string, states: string[], initial: string, parent?: string) => Region;
export type Guard = (c: Config) => boolean;
export declare const is: (r: string, ...states: string[]) => Guard;
export declare const and: (...gs: Guard[]) => Guard;
export declare const or: (...gs: Guard[]) => Guard;
export declare const not: (g: Guard) => Guard;
export declare const A: (...events: string[]) => Emit[];
export declare const S: (...events: string[]) => Emit[];
/**
 * Transition collector: `t(ids, region, from, to, event, guard?, emits?)`; `from`/`event` may be lists.
 * `ids` links each transition to the machine row (`NN#id`) it implements.
 */
export declare function transitions(): {
    list: Transition[];
    t: (ids: string[], region: string, from: string | string[], to: string, event: string | string[], guard?: Guard, emits?: Emit[]) => void;
};
/**
 * "Deliveries as external events" slice: the same model without A emissions. Deliveries (`gateway.confirms`, ...)
 * become events the slice chooses when to fire, so the reduction sees the states "in between" (paying, refunding,
 * failure between batches), which in the normal model never show up at a point with no message in flight.
 */
export declare function withExternalDeliveries<M extends {
    transitions: Transition[];
}>(model: M): M;
type MachineDoc = {
    nn?: string;
    name?: string;
    text: string;
};
/** `NN#id` IDs from the machines' Transitions table (NN from `nn` or from the name `NN-element.md`). */
export declare function machineTransitionIds(machineDocs: MachineDoc[]): Set<string>;
/**
 * `NN#id` IDs cited by the model's transitions (and `ignoredIds`) that don't exist in the machine's Transitions table.
 * Accepts `{ nn, text }` or the `machineDocs` from `loadMachinesAndFlows` (`{ name, text }`).
 */
export declare function missingModelIds(model: {
    transitions: Transition[];
    ignoredIds?: string[];
}, machineDocs: MachineDoc[]): string[];
/**
 * The inverse: transitions of the given machines that no model transition cites, nor `model.ignoredIds` (modeled by
 * absence: "nothing happens"). `outside` = IDs deliberately left out of the model (write why in the model header).
 * A transition marked "(removed" in the machine doesn't count.
 */
export declare function unmodeledMachineIds(model: {
    transitions: Transition[];
    ignoredIds?: string[];
}, machineDocs: MachineDoc[], outside?: string[]): string[];
export {};
