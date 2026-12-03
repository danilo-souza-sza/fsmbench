export declare const TRANSITION_REF: RegExp;
/** IDs in the first column of the "## Transitions" table(s) and the ones marked internal. */
export declare function machineTransitions(doc: string): {
    ids: Set<string>;
    internal: Set<string>;
};
/** `NN#id` references in the flows → where they appear. With `pathOnly`, only those on `**Path:**` lines. */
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
