export interface KitConfig {
    /** Folder of verified documentation (`file#symbol` citations are checked in every .md under it). */
    docs: string;
    /** State machines: one file per element, `NN-name.md`. */
    machines: string;
    /** Flows (journeys): point to transitions `NN#id`. */
    flows: string;
    /** Which files of the flows folder are flows (regex on the name). */
    flowFilePattern: string;
    /** Documents skipped by the citation check (e.g. generated ones). */
    skipDocs: string[];
    /** TS module exporting `domains` for `machines reduce` (see README). */
    reduceModule?: string;
}
export declare const DEFAULTS: KitConfig;
export declare function loadConfig(root?: string): KitConfig;
