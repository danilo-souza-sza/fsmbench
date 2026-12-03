/** State values declared by `ref` (`Type` or `Type.field`) in the file text. */
export declare function declaredStates(source: string, file: string, ref: string): string[] | null;
export interface StatesReport {
    refs: string[];
    missing: string[];
    unresolved: string[]; /** States `in backticks` in the 1st column that no listed type declares (warning: derived or not coded yet). */
    extra: string[];
}
export declare function missingStates(doc: string, readSource: (f: string) => string | null): StatesReport;
