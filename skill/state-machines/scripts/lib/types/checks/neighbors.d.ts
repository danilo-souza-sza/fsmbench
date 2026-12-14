type Doc = {
    name: string;
    text: string;
};
export interface Neighbor {
    ref: string;
    hop: number;
    via: string;
}
export interface NeighborReport {
    /** false: nothing in the docs is, or cites, the start */
    found: boolean;
    /** transitions reached, nearest first */
    transitions: Neighbor[];
    /** transition (the start or a reached one) → flow nodes that mention it */
    flows: Map<string, string[]>;
    /** places outside the flows and the transition rows that cite the start (interactions, findings, states, defects) */
    mentions: string[];
    /** symbols cited by more than `hub` transitions: not walked, they would link everything to everything */
    hubs: string[];
}
export declare function neighbors(start: string, machineDocs: Doc[], flows: Doc[], allDocs: Doc[], { depth, hub }?: {
    depth?: number;
    hub?: number;
}): NeighborReport;
export {};
