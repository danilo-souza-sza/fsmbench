/**
 * What a change touches: for each code file changed since `base`, the machine transitions that cite it, the flows
 * whose **Path** goes through them, and the citations the change left stale (missing symbol, or a test cited as
 * `file › test name` that no longer exists). It only reports; whoever makes the change decides.
 */
import { execSync } from 'node:child_process';
import { checkRefs, readText, type RefProblem } from './symbols';
import { TRANSITION_REF } from './trace';

export function changedFiles(base: string, root = '.'): string[] {
  const run = (cmd: string) => { try { return execSync(cmd, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); } catch { return []; } };
  return [...new Set([...run(`git diff --name-only ${base}`), ...run('git ls-files --others --exclude-standard')])];
}

const TEST_REF = /`?((?:[\w.-]+\/)*[\w.-]+\.(?:test|spec)\.[tj]sx?|(?:[\w.-]+\/)*test_[\w-]+\.py|(?:[\w.-]+\/)*[\w-]+_test\.py)\s*›\s*([^`|]+)`?/g;

export const ROW_ID = /^\|\s*([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)\s*\|/;

/** Rows of a machine with this id: the ones in the Transitions section; if there are none, the ones in any other table. */
export function rowsOf(text: string, id: string): string[] {
  const inside: string[] = [], any: string[] = [];
  let inTransitions = false;
  for (const line of text.split('\n')) {
    if (/^## /.test(line)) { inTransitions = /Transi/.test(line); continue; }
    if (ROW_ID.exec(line)?.[1] === id) (inTransitions ? inside : any).push(line);
  }
  return inside.length ? inside : any;
}

/** One-line summary of a transition row: "From → To · Trigger · Channel" (columns 2 to 4), to pick which rows to read. */
export function compactRow(line: string, max = 110): string {
  const text = line.split('|').slice(2, 5).map(c => c.trim()).filter(Boolean).join(' · ');
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

/** Id of the flow node a heading opens (`#### LOAD.DAILY — …`), if it opens one. */
export const nodeId = (l: string) => /^#{2,6}\s+([A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)*)(?![\w.])/.exec(l)?.[1];

/**
 * Text of one flow node: from the heading that starts with the id to the next node or heading of the same level
 * or above. Also returns the ids of the sub-nodes (`ID.SOMETHING`), which are left out of the text. `null`: no such id.
 */
export function nodeOf(text: string, id: string): { text: string; children: string[] } | null {
  const lines = text.split('\n');
  const start = lines.findIndex(l => nodeId(l) === id);
  if (start < 0) return null;
  const level = /^#+/.exec(lines[start])![0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const h = /^(#+)\s/.exec(lines[i]);
    if (h && (nodeId(lines[i]) || h[1].length <= level)) { end = i; break; }
  }
  const children = lines.slice(end).map(nodeId).filter((c): c is string => !!c && c.startsWith(id + '.'));
  return { text: lines.slice(start, end).join('\n').trimEnd(), children };
}

export interface ImpactReport {
  /** changed file → transitions `NN#id` whose rows cite it */
  transitions: Map<string, string[]>;
  /** transition → flows (file:line) whose Path goes through it */
  flowsByTransition: Map<string, string[]>;
  staleRefs: RefProblem[];
  staleTests: string[];
}

export function impact(
  changed: string[],
  machineDocs: { name: string; text: string }[],
  flows: { name: string; text: string }[],
  allDocs: { name: string; text: string }[],
  files: string[]
): ImpactReport {
  const code = changed.filter(f => !f.endsWith('.md'));
  const transitions = new Map<string, string[]>();
  for (const { name, text } of machineDocs) {
    const nn = /(\d\d)-[^/]*\.md$/.exec(name)?.[1];
    if (!nn) continue;
    for (const line of text.split('\n')) {
      const id = ROW_ID.exec(line)?.[1];
      if (!id) continue;
      for (const f of code) if (line.includes(f) || line.includes(f.split('/').pop()! + '#')) {
        if (!transitions.has(f)) transitions.set(f, []);
        transitions.get(f)!.push(`${nn}#${id}`);
      }
    }
  }
  const wanted = new Set([...transitions.values()].flat());
  const flowsByTransition = new Map<string, string[]>();
  for (const { name, text } of flows) {
    text.split('\n').forEach((line, i) => {
      if (!/\*\*(?:Path|Caminho)/.test(line)) return;
      for (const m of line.matchAll(TRANSITION_REF)) {
        const key = `${m[1]}#${m[2]}`;
        if (!wanted.has(key)) continue;
        if (!flowsByTransition.has(key)) flowsByTransition.set(key, []);
        flowsByTransition.get(key)!.push(`${name}:${i + 1}`);
      }
    });
  }
  const { problems: staleRefs } = checkRefs(allDocs, { files, readFile: readText, only: code });
  const staleTests: string[] = [];
  const unquote = (s: string) => s.replace(/["“”]/g, '');
  for (const { name, text } of allDocs) {
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(TEST_REF)) {
        const file = files.find(f => f === m[1] || f.endsWith('/' + m[1]));
        if (!file || !code.includes(file)) continue;
        const src = readText(file);
        if (src == null) continue;
        // `file › describe › test`: compare only the test name (last part), without quotes on either side
        const title = unquote(m[2].split('›').pop()!).split('…')[0].trim().slice(0, 30);
        if (title.length >= 8 && !unquote(src).includes(title)) staleTests.push(`${name}:${i + 1} cites a missing test: ${m[1]} › ${title}…`);
      }
    });
  }
  return { transitions, flowsByTransition, staleRefs, staleTests };
}
