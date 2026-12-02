export declare const TRANSITION_REF: RegExp;
/** IDs da primeira coluna da(s) tabela(s) de "## Transições" e os marcados como internos. */
export declare function machineTransitions(doc: string): {
    ids: Set<string>;
    internal: Set<string>;
};
/** Referências `NN#id` nos fluxos → onde aparecem. Com `pathOnly`, só as das linhas `**Caminho:**`. */
export declare function flowRefs(flows: {
    name: string;
    text: string;
}[], { pathOnly }?: {
    pathOnly?: boolean | undefined;
}): Map<string, string[]>;
export declare function trace(machines: Map<string, {
    ids: Set<string>;
    internal: Set<string>;
}>, refs: Map<string, string[]>, pathRefs?: Map<string, string[]>): {
    dangling: string[];
    uncovered: string[];
};
export declare function loadMachinesAndFlows(machinesDir: string, flowsDir: string, flowPattern: RegExp): {
    machines: Map<string, {
        ids: Set<string>;
        internal: Set<string>;
    }>;
    machineDocs: {
        name: string;
        text: string;
    }[];
    flows: {
        name: string;
        text: string;
    }[];
    refs: Map<string, string[]>;
    pathRefs: Map<string, string[]>;
};
