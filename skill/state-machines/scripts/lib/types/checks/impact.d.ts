import { type RefProblem } from './symbols';
export declare function changedFiles(base: string, root?: string): string[];
export declare const ROW_ID: RegExp;
/** Rows of a machine with this id: the ones in the Transitions section; if there are none, the ones in any other table. */
export declare function rowsOf(text: string, id: string): string[];
/** One-line summary of a transition row: "From → To · Trigger · Channel" (columns 2 to 4), to pick which rows to read. */
export declare function compactRow(line: string, max?: number): string;
/** Id of the flow node a heading opens (`#### LOAD.DAILY — …`), if it opens one. */
export declare const nodeId: (l: string) => string | undefined;
/**
 * Text of one flow node: from the heading that starts with the id to the next node or heading of the same level
 * or above. Also returns the ids of the sub-nodes (`ID.SOMETHING`), which are left out of the text. `null`: no such id.
 */
export declare function nodeOf(text: string, id: string): {
    text: string;
    children: string[];
} | null;
export interface ImpactReport {
    /** changed file → transitions `NN#id` whose rows cite it */
    transitions: Map<string, string[]>;
    /** transition → flows (file:line) whose Path goes through it */
    flowsByTransition: Map<string, string[]>;
    staleRefs: RefProblem[];
    staleTests: string[];
}
export declare function impact(changed: string[], machineDocs: {
    name: string;
    text: string;
}[], flows: {
    name: string;
    text: string;
}[], allDocs: {
    name: string;
    text: string;
}[], files: string[]): ImpactReport;
