/** Ajudantes para escrever modelos curtos (o mesmo estilo dos modelos do Family Vault). */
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
 * Coletor de transições: `t(ids, região, de, para, evento, guarda?, emissões?)`, com `de`/`evento` podendo ser listas.
 * `ids` liga cada transição à linha da máquina (`NN#id`) que ela implementa.
 */
export function transitions() {
  const list: Transition[] = [];
  const t = (ids: string[], region: string, from: string | string[], to: string, event: string | string[], guard?: Guard, emits?: Emit[]) => {
    for (const e of [event].flat()) for (const f of [from].flat()) list.push({ ids, region, from: f, to, event: e, guard, emits });
  };
  return { list, t };
}
