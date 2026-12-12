/**
 * Flows × machines: a flow pointing to a missing transition (`NN#id`) is stale; a transition no flow walks through
 * (**Path** line) and not marked internal needs a journey.
 * Mark internal in the machine's frontmatter: `x-fsmbench-internal-transitions: [3, 7, M1.2]` (or, when the key is
 * absent, the older comment `<!-- internal-transitions: 3, 7, M1.2 -->`). A row marked "(removed on …)" is history.
 * The Portuguese tokens (`transicoes-internas`, `**Caminho`, `(removida em`, `## Transições`) are still accepted.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { frontmatterList } from '../okf';

export const TRANSITION_REF = /(?<![\w#])(\d{2})#([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)/g;

/** IDs in the first column of the "## Transitions" table(s) and the ones marked internal. */
export function machineTransitions(doc: string): { ids: Set<string>; internal: Set<string> } {
  const ids = new Set<string>();
  for (const [, body] of doc.matchAll(/^##+ [^\n]*Transi(?:[çc]|tion)[^\n]*$([\s\S]*?)(?=^## |(?![\s\S]))/gm)) {
    for (const line of body.split('\n')) {
      const m = /^\|\s*([^|]+?)\s*\|/.exec(line);
      if (m && /^[A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*$/.test(m[1]) && !/\((?:removed on|removida em) /.test(line)) ids.add(m[1]);
    }
  }
  const decl = /<!--\s*(?:internal-transitions|transicoes-internas):\s*([^>]*?)\s*-->/.exec(doc);
  const internal = new Set(frontmatterList(doc, 'x-fsmbench-internal-transitions') ?? (decl ? decl[1].split(',').map(s => s.trim()).filter(Boolean) : []));
  return { ids, internal };
}

/** `NN#id` references in the flows → where they appear. With `pathOnly`, only those on `**Path:**` lines. */
export function flowRefs(flows: { name: string; text: string }[], { pathOnly = false } = {}): Map<string, string[]> {
  const refs = new Map<string, string[]>();
  for (const { name, text } of flows) {
    text.split('\n').forEach((line, i) => {
      if (pathOnly && !/\*\*(?:Path|Caminho)/.test(line)) return;
      for (const m of line.matchAll(TRANSITION_REF)) {
        const key = `${m[1]}#${m[2]}`;
        if (!refs.has(key)) refs.set(key, []);
        refs.get(key)!.push(`${name}:${i + 1}`);
      }
    });
  }
  return refs;
}

export function trace(
  machines: Map<string, { ids: Set<string>; internal: Set<string> }>,
  refs: Map<string, string[]>,
  pathRefs: Map<string, string[]> = refs
): { dangling: string[]; uncovered: string[] } {
  const dangling: string[] = [];
  for (const [key, where] of refs) {
    const [nn, id] = key.split('#');
    if (!machines.get(nn)?.ids.has(id)) dangling.push(`${key} (in ${where.slice(0, 3).join(', ')})`);
  }
  const uncovered: string[] = [];
  for (const [nn, { ids, internal }] of machines) for (const id of ids) if (!pathRefs.has(`${nn}#${id}`) && !internal.has(id)) uncovered.push(`${nn}#${id}`);
  return { dangling, uncovered };
}

export function loadMachinesAndFlows(machinesDir: string, flowsDir: string, flowPattern: RegExp) {
  const machines = new Map<string, { ids: Set<string>; internal: Set<string> }>();
  const machineDocs: { name: string; text: string }[] = [];
  if (existsSync(machinesDir)) {
    for (const f of readdirSync(machinesDir).filter(f => /^\d\d-.*\.md$/.test(f)).sort()) {
      const text = readFileSync(join(machinesDir, f), 'utf8');
      machines.set(f.slice(0, 2), machineTransitions(text));
      machineDocs.push({ name: join(machinesDir, f), text });
    }
  }
  const flows = existsSync(flowsDir)
    ? readdirSync(flowsDir).filter(f => flowPattern.test(f)).sort().map(f => ({ name: join(flowsDir, f), text: readFileSync(join(flowsDir, f), 'utf8') }))
    : [];
  return { machines, machineDocs, flows, refs: flowRefs(flows), pathRefs: flowRefs(flows, { pathOnly: true }) };
}
