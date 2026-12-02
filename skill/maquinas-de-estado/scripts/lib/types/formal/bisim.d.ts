/**
 * Redução por bissimulação do modelo formal (uso: `maquinas reduce`, `reduceSlice`; veredito em references/4 da skill).
 *
 * - LTS quiescente: estado = config sem evento A pendente. Ação = evento externo (o mundo pode mandá-lo sempre;
 *   evento ignorado = laço). `s --e--> s'` para TODA config quiescente `s'` alcançável depois de `step(s, e)`
 *   entregando os A pendentes em qualquer ordem (canal A entregue em algum momento; perda e atraso entre ações
 *   do usuário são tema do explorador). Como as entregas (τ) ficam dentro da ação, o LTS não tem τ: a
 *   bissimulação forte dele é a bissimulação fraca do LTS completo comparada nos pontos quiescentes.
 * - Rótulo = `observe(config)` (ou uma projeção dela). Equivalência por refinamento de partições por assinatura
 *   (Kanellakis–Smolka). `bisimulation(lts, true)` também calcula a fraca (τ* a τ*) para LTS com τ.
 *
 * Uso direto: `buildLTS(model)` + `analyze(model, lts, opts)`, ou `reduceSlice` (fatias).
 */
import { type Config, type Model } from './types';
export declare const TAU = "\u03C4";
export interface LTS {
    /** Rótulo observável de cada estado (string canônica). */
    label: string[];
    /** Arestas de cada estado: [ação, destino]. Ação `TAU` = silenciosa. */
    out: [string, number][][];
}
/** Estados alcançáveis por τ* a partir de cada estado (inclui o próprio). */
export declare function tauClosure(lts: LTS): number[][];
/**
 * Refinamento de partições por assinatura. `weak=false`: bissimulação forte (τ é uma ação comum).
 * `weak=true`: s ≈ t sse mesmo rótulo e todo s =a⇒ s' (τ* a τ*, ou τ* para a=τ) tem t =a⇒ t' com s' ≈ t'.
 * Devolve a classe de cada estado (0..k-1, na ordem da primeira ocorrência).
 */
export declare function bisimulation(lts: LTS, weak?: boolean): number[];
export interface ModelLTS {
    configs: Config[];
    out: [string, number][][];
    /** Predecessor no BFS (caminho mais curto desde a config inicial): [estado, evento externo]. */
    parent: ([number, string] | null)[];
    depth: number[];
    /** Ações externas cujo resultado depende da ordem de entrega dos A (mais de um destino). */
    nondeterministic: number;
    /** Maior conjunto de eventos A em trânsito visto entre duas ações externas. */
    maxPending: number;
    truncated: boolean;
}
/** `settle(c, e)`: configs quiescentes depois de `e`, com os A entregues em qualquer ordem; `null` = laço. */
export declare function makeSettle<O>(model: Model<O>): {
    settle: (c: Config, e: string, k?: string) => Config[] | null;
    ckey: (c: Config) => string;
    stats: {
        maxPending: number;
    };
};
export declare function buildLTS<O>(model: Model<O>, maxStates?: number): ModelLTS;
/** Eventos externos do caminho mais curto até o estado (os A são entregues entre eles). */
export declare function pathTo(lts: ModelLTS, s: number): string[];
export interface Pair {
    /** O que difere entre os dois (regiões do modelo ou campos da observação). */
    differ: string[];
    /** Quantos pares (distintos no que difere) caem neste padrão. */
    count: number;
    a: string[];
    b: string[];
    configA: Config;
    configB: Config;
}
/** Classes com membros que diferem em `field`: por padrão de diferença, o par de caminho mais curto. */
export declare function pairsWithin(lts: ModelLTS, cls: number[], fields: string[], value: (i: number, f: string) => unknown, tag?: (i: number) => string): Pair[];
export interface Analysis {
    configs: number;
    edges: number;
    nondeterministic: number;
    maxPending: number;
    observations: number;
    classes: number;
    /** Fusões de estados de uma região: toda troca x↔y entre configs alcançáveis cai na mesma classe. */
    merges: {
        region: string;
        states: [string, string];
        pairs: number;
    }[];
    /** Regiões cujos estados são todos fundíveis entre si. */
    irrelevantRegions: string[];
    /** Mesma classe (observação completa), regiões de negócio diferentes. */
    suspicious: Pair[];
    /** Só a tela (`screen`): classes onde a verdade (campos de `truth`) difere = saída decodificada errada. */
    screenClasses: number;
    decoding: (Pair & {
        mensagem: string;
    })[];
}
export declare function labelLTS<O>(lts: ModelLTS, observe: (c: Config) => O): LTS;
export declare function analyze<O extends object>(model: Model<O>, lts: ModelLTS, opts: {
    business: string[];
    screen: (keyof O)[];
    truth: (keyof O)[];
}): Analysis;
/**
 * Procura, no modelo `model` (em geral o completo), uma sequência de até `maxDepth` eventos externos que dê
 * observações diferentes partindo de `a` e de `b` (busca em largura sobre pares, A entregues entre as ações).
 * `null` = nada distingue até essa profundidade. Passo não determinístico: compara os conjuntos de observações e
 * só segue quando os dois lados têm um destino.
 */
export declare function distinguish<O>(model: Model<O>, a: Config, b: Config, maxDepth: number, project?: (o: O) => unknown): {
    by: string[] | null;
    pairs: number;
};
