/** Configuration of the project using the kit (`machines.config.json` at the root). All paths are relative to the root. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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

export const DEFAULTS: KitConfig = {
  docs: 'docs',
  machines: 'docs/states',
  flows: 'docs/flows',
  flowFilePattern: '^\\d\\d-.*\\.md$',
  skipDocs: []
};

export function loadConfig(root = '.'): KitConfig {
  const p = join(root, 'machines.config.json');
  if (!existsSync(p)) return { ...DEFAULTS };
  return { ...DEFAULTS, ...JSON.parse(readFileSync(p, 'utf8')) };
}
