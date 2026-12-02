/** `arquivo#símbolo[,símbolo]` (o `NN#id` das transições não tem extensão de arquivo, então não casa). */
export declare const SYMBOL_REF: RegExp;
/** O símbolo existe no texto do arquivo? Rota: a chamada `.post('/api/x'` (Express) ou `@app.post("/api/x")` (Python). */
export declare function hasSymbol(src: string, symbol: string, file: string): boolean;
/** Linhas fora de blocos ``` (índice 0-based → texto). */
export declare function proseLines(text: string): [number, string][];
/** Arquivos do repositório (git ls-files; sem git, varre o disco). */
export declare function repoFiles(root?: string): string[];
/** Caminho completo de uma citação possivelmente curta (`store.ts`), desempatando pelo próprio documento. */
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
/** Citações que não batem com o código. `only`: confere só citações destes arquivos de código. */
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
/** Todos os .md de uma pasta (recursivo), menos os ignorados. */
export declare function markdownFiles(dir: string, skip?: string[]): string[];
export declare const readText: (f: string) => string | null;
