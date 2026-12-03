/** Helpers for writing short models: regions, transitions, guards and S/A emissions. */
import type { Config, Emit, Region, Transition } from './types';

export const region = (name: string, machine: string, states: string[], initial: string, parent?: string): Region =>
  ({ name, machine, states, initial, ...(parent ? { parent } : {}) });

export type Guard = (c: Config) => boolean;
export const is = (r: string, ...states: string[]): Guard => c => states.includes(c[r]);
export const and = (...gs: Guard[]): Guard => c => gs.every(g => g(c));
export const or = (...gs: Guard[]): Guard => c => gs.some(g => g(c));
export const not = (g: Guard): Guard => c => !g(c);
export const A = (...events: string[]): Emit[] => events.map(event => ({ event, channel: 'A' as const }));
export const S = (...events: string[]): Emit[] => events.map(event => ({ event, channel: 'S' as const }));

/**
 * Transition collector: `t(ids, region, from, to, event, guard?, emits?)`; `from`/`event` may be lists.
 * `ids` links each transition to the machine row (`NN#id`) it implements.
 */
export function transitions() {
  const list: Transition[] = [];
  const t = (ids: string[], region: string, from: string | string[], to: string, event: string | string[], guard?: Guard, emits?: Emit[]) => {
    for (const e of [event].flat()) for (const f of [from].flat()) list.push({ ids, region, from: f, to, event: e, guard, emits });
  };
  return { list, t };
}

/**
 * "Deliveries as external events" slice: the same model without A emissions. Deliveries (`gateway.confirms`, ...)
 * become events the slice chooses when to fire, so the reduction sees the states "in between" (paying, refunding,
 * failure between batches), which in the normal model never show up at a point with no message in flight.
 */
export function withExternalDeliveries<M extends { transitions: Transition[] }>(model: M): M {
  return { ...model, transitions: model.transitions.map(t => ({ ...t, emits: t.emits?.filter(e => e.channel === 'S') })) };
}

type MachineDoc = { nn?: string; name?: string; text: string };

/** `NN#id` IDs from the machines' Transitions table (NN from `nn` or from the name `NN-element.md`). */
export function machineTransitionIds(machineDocs: MachineDoc[]): Set<string> {
  const known = new Set<string>();
  for (const { nn: given, name, text } of machineDocs) {
    const nn = given ?? /(\d\d)-[^/\\]*$/.exec(name ?? '')?.[1];
    if (!nn) throw new Error(`machine without NN (pass { nn } or a name NN-element.md): ${name ?? '?'}`);
    for (const [, body] of text.matchAll(/^##+ [^\n]*Transi(?:[çc]|tion)[^\n]*$([\s\S]*?)(?=^## |(?![\s\S]))/gm))
      for (const line of body.split('\n')) { const m = /^\|\s*([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)\s*\|/.exec(line); if (m) known.add(`${nn}#${m[1]}`); }
  }
  return known;
}

/**
 * `NN#id` IDs cited by the model's transitions (and `ignoredIds`) that don't exist in the machine's Transitions table.
 * Accepts `{ nn, text }` or the `machineDocs` from `loadMachinesAndFlows` (`{ name, text }`).
 */
export function missingModelIds(model: { transitions: Transition[]; ignoredIds?: string[] }, machineDocs: MachineDoc[]): string[] {
  const known = machineTransitionIds(machineDocs);
  return [...new Set([...model.transitions.flatMap(t => t.ids), ...(model.ignoredIds ?? [])])].filter(id => !known.has(id)).sort();
}

/**
 * The inverse: transitions of the given machines that no model transition cites, nor `model.ignoredIds` (modeled by
 * absence: "nothing happens"). `outside` = IDs deliberately left out of the model (write why in the model header).
 * A transition marked "(removed" in the machine doesn't count.
 */
export function unmodeledMachineIds(model: { transitions: Transition[]; ignoredIds?: string[] }, machineDocs: MachineDoc[], outside: string[] = []): string[] {
  const inModel = new Set([...model.transitions.flatMap(t => t.ids), ...(model.ignoredIds ?? [])]);
  const removed = new Set(machineDocs.flatMap(d => [...machineTransitionIds([{ ...d, text: d.text.split('\n').filter(l => /\((?:removed|removida)/.test(l) || /^#/.test(l)).join('\n') }])]));
  return [...machineTransitionIds(machineDocs)].filter(id => !inModel.has(id) && !removed.has(id) && !outside.includes(id)).sort();
}
