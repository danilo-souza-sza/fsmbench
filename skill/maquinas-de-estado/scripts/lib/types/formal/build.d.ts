/** Ajudantes para escrever modelos curtos (o mesmo estilo dos modelos do Family Vault). */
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
/**
 * IDs `NN#id` citados pelas transições do modelo que não existem na tabela de Transições da máquina (texto do .md).
 * Aceita `{ nn, text }` ou os `machineDocs` de `loadMachinesAndFlows` (`{ name, text }`, NN tirado do nome do arquivo).
 */
export declare function missingModelIds(model: {
    transitions: Transition[];
}, machineDocs: {
    nn?: string;
    name?: string;
    text: string;
}[]): string[];
