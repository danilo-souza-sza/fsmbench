/**
 * Redução por bissimulação de um modelo, por fatias (AGENTS: passo "simplificar antes de codar").
 * Cada fatia = eventos de preparação (aplicados em ordem, com os A entregues na hora) + alfabeto de eventos externos.
 * O LTS de cada fatia é completo (sem corte); o modelo inteiro costuma não caber.
 */
import { type Analysis, type ModelLTS } from './bisim';
import { type Config, type Model } from './types';
export interface ReduceSlice {
    setup?: string[];
    events: string[];
}
export interface ReduceOptions<O> {
    /** Regiões com significado de negócio: pares que só diferem fora delas não são "suspeitos". */
    business: string[];
    /** Campos da observação que a pessoa vê na tela. */
    screen: (keyof O)[];
    /** Campos da observação que são a verdade (o que ela tem, paga, perdeu). */
    truth: (keyof O)[];
}
/** Aplica eventos em ordem, entregando os assíncronos em FIFO (estado de partida da fatia). */
export declare function fifo<O>(model: Model<O>, c: Config, events: string[]): Config;
export declare function reduceSlice<O extends object>(model: Model<O>, slice: ReduceSlice, opts: ReduceOptions<O>, maxStates?: number): {
    lts: ModelLTS;
    a: Analysis;
};
/** Relatório curto de uma fatia: o que a pessoa nunca distingue e onde a tela mente. */
export declare function formatAnalysis(name: string, a: Analysis, ms?: number): string[];
