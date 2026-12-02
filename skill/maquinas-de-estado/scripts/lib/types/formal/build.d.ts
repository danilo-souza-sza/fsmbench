/** Ajudantes para escrever modelos curtos: regiões, transições, guardas e emissões S/A. */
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
 * Coletor de transições: `t(ids, região, de, para, evento, guarda?, emissões?)`, com `de`/`evento` podendo ser listas.
 * `ids` liga cada transição à linha da máquina (`NN#id`) que ela implementa.
 */
export declare function transitions(): {
    list: Transition[];
    t: (ids: string[], region: string, from: string | string[], to: string, event: string | string[], guard?: Guard, emits?: Emit[]) => void;
};
/**
 * Fatia "entregas como eventos externos": o mesmo modelo sem as emissões A. As entregas (`gateway.confirma`, ...)
 * passam a ser eventos que a fatia escolhe quando disparar, e a redução enxerga os estados "no meio" (pagando,
 * reembolsando, falha entre lotes), que no modelo normal nunca aparecem em ponto sem mensagem em trânsito.
 */
export declare function withExternalDeliveries<M extends {
    transitions: Transition[];
}>(model: M): M;
type MachineDoc = {
    nn?: string;
    name?: string;
    text: string;
};
/** IDs `NN#id` da tabela de Transições das máquinas (NN de `nn` ou do nome `NN-elemento.md`). */
export declare function machineTransitionIds(machineDocs: MachineDoc[]): Set<string>;
/**
 * IDs `NN#id` citados pelas transições do modelo que não existem na tabela de Transições da máquina.
 * Aceita `{ nn, text }` ou os `machineDocs` de `loadMachinesAndFlows` (`{ name, text }`).
 */
export declare function missingModelIds(model: {
    transitions: Transition[];
    ignoredIds?: string[];
}, machineDocs: MachineDoc[]): string[];
/**
 * O inverso: transições das máquinas passadas que nenhuma transição do modelo cita nem `model.ignoredIds` (modeladas
 * por ausência: "nada acontece"). `outside` = IDs deliberadamente
 * fora do modelo (escreva o motivo no cabeçalho do modelo). Transição marcada "(removida" na máquina não conta.
 */
export declare function unmodeledMachineIds(model: {
    transitions: Transition[];
    ignoredIds?: string[];
}, machineDocs: MachineDoc[], outside?: string[]): string[];
export {};
