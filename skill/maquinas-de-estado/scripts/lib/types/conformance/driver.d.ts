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
    /**
     * Eventos do alfabeto sorteados só quando o modelo os aceita (ex.: evento fantasma que escolhe o cenário, como
     * "o cartão vai ser recusado"). Os demais são sorteados em qualquer estado: o modelo ignora o que não está
     * habilitado e o código tem de ignorar também — isso também é teste (pessoa cancela o que já acabou).
     */
    onlyWhenEnabled?: string[];
}
/**
 * Roteiros aleatórios: em cada passo, um evento externo do alfabeto (em qualquer estado, salvo `onlyWhenEnabled`) ou
 * a entrega de uma mensagem pendente, em qualquer ordem (com repetição, perda e mensagens sem pedido opcionais).
 * Entregas aparecem como `>evento`. Evento do alfabeto fora de `model.externalEvents` é erro (nome digitado errado).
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
export interface ConformOptions {
    /**
     * Divergência de um defeito conhecido (ACHADOS). Quando casa, o roteiro (reduzido) é anotado em `onKnown` e a conformidade
     * segue para o próximo roteiro — o defeito conhecido não esconde os outros. Case pelo sintoma exato
     * (campo + valores), não só pelo campo.
     */
    known?: (d: Divergence) => boolean;
    onKnown?: (d: Divergence) => void;
    /** Reduz o roteiro da divergência ao mínimo que ainda diverge (padrão: sim). */
    shrink?: boolean;
}
/**
 * Aplica cada roteiro ao modelo e ao código e compara os campos `fields` do estado abstrato depois de cada passo.
 * `abstractModel` traduz a config do modelo para os mesmos campos que o driver devolve em `observe`.
 * Devolve a primeira divergência que não é defeito conhecido, já com o roteiro reduzido ao mínimo.
 */
export declare function conform<O>(model: Model<O>, driver: Driver, scripts: string[][], abstractModel: (c: Config) => Record<string, string>, fields: string[], opts?: ConformOptions): Promise<Divergence | null>;
export declare function formatDivergence(d: Divergence): string;
