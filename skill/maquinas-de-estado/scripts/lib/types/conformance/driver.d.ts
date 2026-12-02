import { type Config, type Model } from '../formal/types';
export interface Driver {
    reset(): Promise<void>;
    apply(event: string): Promise<void>;
    observe(): Promise<Record<string, string>>;
    close(): Promise<void>;
}
/** Driver de processo externo (ex.: `python3 -m meu_driver`), com tempo-limite por pedido. */
export declare class ProcessDriver implements Driver {
    private proc;
    private buffer;
    private waiting;
    private stderr;
    constructor(command: string, args: string[], opts?: {
        cwd?: string;
        env?: NodeJS.ProcessEnv;
        timeoutMs?: number;
    });
    private timeoutMs;
    private request;
    reset(): Promise<void>;
    apply(event: string): Promise<void>;
    observe(): Promise<Record<string, string>>;
    close(): Promise<void>;
}
/** Gerador pseudoaleatório determinístico (mulberry32): o mesmo `seed` reproduz o mesmo roteiro. */
export declare function rng(seed: number): () => number;
export interface ScriptOptions {
    runs: number;
    depth: number;
    seed?: number;
    /** Probabilidade de entregar uma mensagem pendente em vez de um evento externo (padrão 0,5). */
    deliver?: number;
    /** Entrega repetida da mesma mensagem (duplicação) — o modelo precisa tratar a repetição. */
    duplicate?: number;
    /** Mensagem pendente descartada (perda). */
    lose?: number;
    /**
     * Mensagens que chegam **sem ninguém ter pedido** (webhook forjado, ação feita direto no painel do sistema externo,
     * reentrega de outro dia). Sem isto, os roteiros só entregam o que o modelo emitiu e a guarda do código para
     * mensagem inesperada nunca é testada (fronteira de confiança).
     */
    unsolicited?: {
        events: string[];
        probability: number;
    };
}
/**
 * Roteiros válidos segundo o modelo: em cada passo, um evento externo do alfabeto ou a entrega de uma mensagem
 * pendente, em qualquer ordem (com repetição e perda opcionais). Entregas aparecem como `>evento`.
 */
export declare function randomScripts<O>(model: Model<O>, alphabet: string[], opts: ScriptOptions): string[][];
export interface Divergence {
    script: string[];
    at: number;
    event: string;
    field: string;
    model: string;
    code: string;
}
/**
 * Aplica cada roteiro ao modelo e ao código e compara os campos `fields` do estado abstrato depois de cada passo.
 * `abstractModel` traduz a config do modelo para os mesmos campos que o driver devolve em `observe`.
 */
export declare function conform<O>(model: Model<O>, driver: Driver, scripts: string[][], abstractModel: (c: Config) => Record<string, string>, fields: string[]): Promise<Divergence | null>;
export declare function formatDivergence(d: Divergence): string;
