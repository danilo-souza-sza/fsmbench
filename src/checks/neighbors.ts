/**
 * Neighbors of a transition: everything the docs already link to it, walked `depth` hops, so a change is read with
 * what it can break elsewhere. Links are exact (ids and `file#symbol` citations), never similarity:
 *  - a transition its row cites (`NN#id`) and the transitions whose rows cite it;
 *  - transitions of any machine whose rows cite the same `file#symbol`;
 *  - the flow nodes and the other docs (interactions, findings) that mention it or cite the same `file#symbol`.
 * The start is a transition `NN#id` or a citation `file#symbol` (then: the transitions that cite that symbol).
 */
import { TRANSITION_REF } from './trace';
import { SYMBOL_REF } from './symbols';
import { ROW_ID, nodeId } from './impact';

type Doc = { name: string; text: string };
type Kind = 'machine' | 'flow' | 'other';
interface Line { where: string; kind: Kind; own?: string; row?: string; transitions: string[]; symbols: string[] }

export interface Neighbor { ref: string; hop: number; via: string }
export interface NeighborReport {
  /** false: nothing in the docs is, or cites, the start */
  found: boolean;
  /** transitions reached, nearest first */
  transitions: Neighbor[];
  /** transition (the start or a reached one) → flow nodes that mention it */
  flows: Map<string, string[]>;
  /** places outside the flows and the transition rows that cite the start (interactions, findings, states, defects) */
  mentions: string[];
  /** rows with an id in the other docs (interaction channels, invariants, findings) that cite a symbol the start's row cites (hubs left out) */
  sameCode: string[];
  /** symbols cited by more than `hub` transitions: not walked, they would link everything to everything */
  hubs: string[];
}

// shortcut: symbols are keyed by file name without the folder (docs cite both forms); two files with the same name
// and the same symbol would be merged. Key by resolved path if that ever shows up.
const symbolKeys = (file: string, items: string) => items.split(',').map(s => `${file.split('/').pop()}#${s.trim()}`);

function scan({ name, text }: Doc, kind: Kind): Line[] {
  const nn = kind === 'machine' ? /(\d\d)-[^/]*\.md$/.exec(name)?.[1] : undefined;
  const out: Line[] = [];
  let inTransitions = false, node: string | undefined, level = 0;
  text.split('\n').forEach((line, i) => {
    const h = /^(#+)\s/.exec(line);
    if (h) {
      if (h[1].length === 2) inTransitions = /Transi/.test(line);
      const id = nodeId(line);
      if (id) { node = id; level = h[1].length; } else if (h[1].length <= level) node = undefined;
    }
    const row = ROW_ID.exec(line)?.[1];
    const own = nn && inTransitions && row ? `${nn}#${row}` : undefined;
    const transitions = [...line.matchAll(TRANSITION_REF)].map(m => `${m[1]}#${m[2]}`);
    const symbols = [...line.matchAll(SYMBOL_REF)].flatMap(m => symbolKeys(m[1], m[2]));
    if (!own && !transitions.length && !symbols.length) return;
    const label = kind === 'flow' ? node : row ?? node;
    out.push({ where: own ?? (label ? `${name} › ${label}` : `${name}:${i + 1}`), kind, own, row, transitions, symbols });
  });
  return out;
}

export function neighbors(
  start: string,
  machineDocs: Doc[],
  flows: Doc[],
  allDocs: Doc[],
  { depth = 1, hub = 8 }: { depth?: number; hub?: number } = {}
): NeighborReport {
  const known = new Set([...machineDocs, ...flows].map(d => d.name));
  const lines = [
    ...machineDocs.flatMap(d => scan(d, 'machine')),
    ...flows.flatMap(d => scan(d, 'flow')),
    ...allDocs.filter(d => !known.has(d.name)).flatMap(d => scan(d, 'other')),
  ];
  const bySymbol = new Map<string, Set<string>>();
  for (const l of lines) if (l.own) for (const s of l.symbols) (bySymbol.get(s) ?? bySymbol.set(s, new Set()).get(s)!).add(l.own);

  const sym = SYMBOL_REF.exec(start);
  SYMBOL_REF.lastIndex = 0;
  const startSymbols = sym ? symbolKeys(sym[1], sym[2]) : [];
  const reached = new Map<string, Neighbor>();
  const hubs = new Set<string>();
  let frontier = sym ? [] : [start];
  const visit = (ref: string, hop: number, via: string, next: string[]) => {
    if (ref === start || reached.has(ref)) return;
    reached.set(ref, { ref, hop, via });
    next.push(ref);
  };
  // a symbol start is not a hub: asking for it is asking for every transition that cites it
  for (const s of startSymbols) for (const t of bySymbol.get(s) ?? []) visit(t, 1, `cites ${s}`, frontier);

  for (let hop = sym ? 2 : 1; hop <= depth; hop++) {
    const next: string[] = [];
    for (const k of frontier) {
      for (const l of lines) {
        if (l.own === k) {
          for (const t of l.transitions) visit(t, hop, `${k} cites it`, next);
          for (const s of l.symbols) {
            const others = [...(bySymbol.get(s) ?? [])].filter(t => t !== k);
            if (others.length > hub) hubs.add(`${s} (${others.length + 1} transitions)`);
            else for (const t of others) visit(t, hop, `shares ${s} with ${k}`, next);
          }
        } else if (l.own && l.transitions.includes(k)) visit(l.own, hop, `cites ${k}`, next);
      }
    }
    frontier = next;
  }

  const cites = (l: Line, ref: string) => l.transitions.includes(ref) || startSymbols.some(s => ref === start && l.symbols.includes(s));
  const flowsBy = new Map<string, string[]>();
  for (const ref of [start, ...reached.keys()]) {
    const nodes = [...new Set(lines.filter(l => l.kind === 'flow' && cites(l, ref)).map(l => l.where))];
    if (nodes.length) flowsBy.set(ref, nodes);
  }
  const mentions = [...new Set(lines.filter(l => l.kind !== 'flow' && !l.own && cites(l, start)).map(l => l.where))];
  // interaction channels and findings rarely cite a transition by id: they cite the code, so link them by the symbol
  const startCode = new Set(lines.filter(l => l.own === start).flatMap(l => l.symbols).filter(s => bySymbol.get(s)!.size <= hub + 1));
  const sameCode = [...new Set(lines.filter(l => l.kind === 'other' && l.row && !mentions.includes(l.where) && l.symbols.some(s => startCode.has(s))).map(l => l.where))];
  const found = lines.some(l => l.own === start) || reached.size > 0 || flowsBy.size > 0 || mentions.length > 0;
  return { found, transitions: [...reached.values()], flows: flowsBy, mentions, sameCode, hubs: [...hubs] };
}
