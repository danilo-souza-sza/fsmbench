import { type RefProblem } from './symbols';
export declare function changedFiles(base: string, root?: string): string[];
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
