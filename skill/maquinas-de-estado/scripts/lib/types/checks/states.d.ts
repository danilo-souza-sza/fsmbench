/** Valores de estado declarados em `ref` (`Tipo` ou `Tipo.campo`) no texto do arquivo. */
export declare function declaredStates(source: string, file: string, ref: string): string[] | null;
export interface StatesReport {
    refs: string[];
    missing: string[];
    unresolved: string[];
}
export declare function missingStates(doc: string, readSource: (f: string) => string | null): StatesReport;
