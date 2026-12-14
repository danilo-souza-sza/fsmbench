type Doc = {
    name: string;
    text: string;
};
export interface Transition {
    id: string;
    from: string[];
    to: string[];
    trigger: string;
    channel: string;
}
/** Rows of the Transitions section(s). `a → b → c` is two arrows, `a ⇄ b` one each way, `→ same` a self-loop. */
export declare function parseTransitions(text: string): Transition[];
export declare function stateDiagram(doc: Doc): string;
/**
 * One transition `NN#id` and the transitions linked to it in any machine (one hop of `neighbors`), each drawn with its
 * own states inside its machine. A whole machine with all its neighbors is too large to read; one transition is not.
 */
export declare function neighborDiagram(start: string, machineDocs: Doc[], flows: Doc[], allDocs: Doc[]): string | null;
export {};
