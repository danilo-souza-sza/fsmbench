import { type RefProblem } from './symbols';
export declare function changedFiles(base: string, root?: string): string[];
export interface ImpactReport {
    /** arquivo alterado → transições `NN#id` cujas linhas o citam */
    transitions: Map<string, string[]>;
    /** transição → fluxos (arquivo:linha) cujo Caminho passa por ela */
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
