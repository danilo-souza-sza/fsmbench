/** Ajudantes para escrever modelos curtos: regiões, transições, guardas e emissões S/A. */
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

/**
 * Fatia "entregas como eventos externos": o mesmo modelo sem as emissões A. As entregas (`gateway.confirma`, ...)
 * passam a ser eventos que a fatia escolhe quando disparar, e a redução enxerga os estados "no meio" (pagando,
 * reembolsando, falha entre lotes), que no modelo normal nunca aparecem em ponto sem mensagem em trânsito.
 */
export function withExternalDeliveries<M extends { transitions: Transition[] }>(model: M): M {
  return { ...model, transitions: model.transitions.map(t => ({ ...t, emits: t.emits?.filter(e => e.channel === 'S') })) };
}

type MachineDoc = { nn?: string; name?: string; text: string };

/** IDs `NN#id` da tabela de Transições das máquinas (NN de `nn` ou do nome `NN-elemento.md`). */
export function machineTransitionIds(machineDocs: MachineDoc[]): Set<string> {
  const known = new Set<string>();
  for (const { nn: given, name, text } of machineDocs) {
    const nn = given ?? /(\d\d)-[^/\\]*$/.exec(name ?? '')?.[1];
    if (!nn) throw new Error(`máquina sem NN (passe { nn } ou um nome NN-elemento.md): ${name ?? '?'}`);
    for (const [, body] of text.matchAll(/^##+ [^\n]*Transi[çc][^\n]*$([\s\S]*?)(?=^## |(?![\s\S]))/gm))
      for (const line of body.split('\n')) { const m = /^\|\s*([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)\s*\|/.exec(line); if (m) known.add(`${nn}#${m[1]}`); }
  }
  return known;
}

/**
 * IDs `NN#id` citados pelas transições do modelo que não existem na tabela de Transições da máquina.
 * Aceita `{ nn, text }` ou os `machineDocs` de `loadMachinesAndFlows` (`{ name, text }`).
 */
export function missingModelIds(model: { transitions: Transition[]; ignoredIds?: string[] }, machineDocs: MachineDoc[]): string[] {
  const known = machineTransitionIds(machineDocs);
  return [...new Set([...model.transitions.flatMap(t => t.ids), ...(model.ignoredIds ?? [])])].filter(id => !known.has(id)).sort();
}

/**
 * O inverso: transições das máquinas passadas que nenhuma transição do modelo cita nem `model.ignoredIds` (modeladas
 * por ausência: "nada acontece"). `outside` = IDs deliberadamente
 * fora do modelo (escreva o motivo no cabeçalho do modelo). Transição marcada "(removida" na máquina não conta.
 */
export function unmodeledMachineIds(model: { transitions: Transition[]; ignoredIds?: string[] }, machineDocs: MachineDoc[], outside: string[] = []): string[] {
  const inModel = new Set([...model.transitions.flatMap(t => t.ids), ...(model.ignoredIds ?? [])]);
  const removed = new Set(machineDocs.flatMap(d => [...machineTransitionIds([{ ...d, text: d.text.split('\n').filter(l => /\(removida/.test(l) || /^#/.test(l)).join('\n') }])]));
  return [...machineTransitionIds(machineDocs)].filter(id => !inModel.has(id) && !removed.has(id) && !outside.includes(id)).sort();
}
