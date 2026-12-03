/**
 * `file#symbol[,symbol]` (a transition's `NN#id` has no file extension, so it doesn't match).
 * Code: TS/JS and Python. Data: `.sql` (identifier), `.yml`/`.yaml` and `.json` (key path).
 */
export declare const SYMBOL_REF: RegExp;
/** Does the symbol exist in the file text? Route: the call `.post('/api/x'` (Express) or `@app.post("/api/x")` (Python). */
export declare function hasSymbol(src: string, symbol: string, file: string): boolean;
/** Lines outside ``` blocks (0-based index → text). */
export declare function proseLines(text: string): [number, string][];
/** Repository files (git ls-files; without git, walks the disk). */
export declare function repoFiles(root?: string): string[];
/** Full path of a possibly short citation (`store.ts`), breaking ties with the document itself. */
export declare function resolvePath(ref: string, docText: string, files: string[]): {
    path?: string;
    missing?: true;
    ambiguous?: string[];
};
export interface RefProblem {
    doc: string;
    line: number;
    ref: string;
    problem: string;
}
/** Citations that don't match the code. `only`: check only citations of these code files. */
export declare function checkRefs(docs: {
    name: string;
    text: string;
}[], opts: {
    files: string[];
    readFile: (f: string) => string | null;
    only?: string[];
}): {
    total: number;
    problems: RefProblem[];
};
/** All .md files under a folder (recursive), except the skipped ones. */
export declare function markdownFiles(dir: string, skip?: string[]): string[];
export declare const readText: (f: string) => string | null;
