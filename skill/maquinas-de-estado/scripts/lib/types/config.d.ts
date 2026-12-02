export interface KitConfig {
    /** Pasta da documentação verificada (citações `arquivo#símbolo` são conferidas em todo .md daqui). */
    docs: string;
    /** Máquinas de estado: um arquivo por elemento, `NN-nome.md`. */
    machines: string;
    /** Fluxos (jornadas): apontam para transições `NN#id`. */
    flows: string;
    /** Quais arquivos da pasta de fluxos são fluxos (regex do nome). */
    flowFilePattern: string;
    /** Documentos ignorados pela conferência de citações (ex.: gerados). */
    skipDocs: string[];
    /** Módulo TS que exporta `domains` para `maquinas reduce` (ver README). */
    reduceModule?: string;
}
export declare const DEFAULTS: KitConfig;
export declare function loadConfig(root?: string): KitConfig;
