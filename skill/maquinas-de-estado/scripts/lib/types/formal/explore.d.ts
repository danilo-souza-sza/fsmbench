/**
 * Verificação de modelo por exploração explícita de estados (BFS) sobre um `Model` de ../types.ts.
 *
 * Estado explorado = (config, fila de eventos A em trânsito, histórico projetado, nº de eventos externos usados).
 * Semântica GALS: `step` aplica o evento e a cadeia S na hora; as emissões A entram na fila. A cada passo o
 * explorador escolhe, de forma não determinística:
 * - entregar QUALQUER evento pendente (fora de ordem: a fila é um multiconjunto);
 * - duplicar um pendente (no máximo uma vez por evento: o original e a cópia ficam marcados);
 * - perder um pendente (só os que `canDrop` permite);
 * - o ambiente gerar um evento externo do cenário (só os que disparam alguma transição).
 * Invariantes `sempre` são checadas em todo estado; `quiescente` só com a fila vazia. BFS: o primeiro estado
 * que viola uma invariante dá o contraexemplo mais curto (em nº de passos, depois do prefixo `setup`).
 */
import { type Config, type Model } from './types';
export interface Scenario {
    name: string;
    description: string;
    /** Prefixo determinístico: cada evento seguido da entrega de todos os A em ordem FIFO (sem falhas). */
    setup?: string[];
    /** Eventos externos que o ambiente pode gerar neste cenário. */
    alphabet: string[];
    /** Máximo de eventos externos depois do prefixo. */
    maxExternal: number;
}
export interface Faults {
    name: string;
    /** Evento A pode ser duplicado (uma vez). */
    canDuplicate: (event: string) => boolean;
    /** Evento A pode ser perdido. */
    canDrop: (event: string) => boolean;
}
export interface Limits {
    /** Máximo de passos (externos + entregas + duplicações + perdas) depois do prefixo. */
    maxDepth: number;
    /** Máximo de eventos A em trânsito; sucessor que passa disso é podado (contado em `pruned`). */
    maxQueue: number;
    /** Teto de estados por cenário (proteção de memória); ao atingir, `truncated` = true. */
    maxStates: number;
}
export interface ExploreOptions extends Limits {
    faults: Faults;
    /** Eventos efetivos que as invariantes leem no histórico; o resto é descartado (e repetições seguidas fundidas). */
    historyEvents: Set<string>;
    /** Contraexemplos com causas distintas por invariante (padrão 1: só o mais curto). */
    maxPerInvariant?: number;
}
export interface TraceStep {
    /** 'externo' | 'entrega' | 'duplica' | 'perde' | 'prefixo' */
    kind: 'externo' | 'entrega' | 'duplica' | 'perde' | 'prefixo';
    event: string;
    /** Regiões que mudaram: 'regiao: A→B'. */
    changes: string[];
    /** Eventos A emitidos neste passo. */
    emitted: string[];
}
export interface Violation {
    invariant: string;
    /** Passos depois do prefixo. */
    length: number;
    /** Eventos externos e falhas do caminho ('externo x', 'perde y', 'duplica z'). */
    causes: string[];
    trace: TraceStep[];
    config: Config;
    pendingAtEnd: string[];
}
export interface ModelError {
    message: string;
    trace: TraceStep[];
}
export interface ExploreResult {
    scenario: string;
    faults: string;
    states: number;
    edges: number;
    pruned: number;
    truncated: boolean;
    maxDepthReached: number;
    violations: Violation[];
    modelErrors: ModelError[];
    ms: number;
    /** Eventos externos do modelo fora do alfabeto e do setup deste cenário (o cenário não os visita). */
    outsideAlphabet: string[];
}
export declare function explore<O>(model: Model<O>, scenario: Scenario, opts: ExploreOptions): ExploreResult;
/** Contraexemplo em uma linha por passo. */
export declare function formatTrace(trace: TraceStep[]): string[];
