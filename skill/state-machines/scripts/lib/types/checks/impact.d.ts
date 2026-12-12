import { type RefProblem } from './symbols';
export declare function changedFiles(base: string, root?: string): string[];
/** Rows of a machine with this id: the ones in the Transitions section; if there are none, the ones in any other table. */
export declare function rowsOf(text: string, id: string): string[];
/** One-line summary of a transition row: "From → To · Trigger · Channel" (columns 2 to 4), to pick which rows to read. */
export declare function compactRow(line: string, max?: number): string;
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
