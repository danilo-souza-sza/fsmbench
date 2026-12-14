/**
 * Mermaid drawing of one machine, straight from its Transitions table (nothing to keep in sync by hand).
 *  - plain: a `stateDiagram-v2` — states and one arrow per transition, labelled `id · trigger (channel)`;
 *  - one transition with its neighbors: a `flowchart` where each transition is a node, so the transitions linked to
 *    it in any machine (see `neighbors`) are drawn next to it, with the link (shared `file#symbol` or citation) on a
 *    dotted line.
 */
import { ROW_ID } from './impact';
import { neighbors } from './neighbors';

type Doc = { name: string; text: string };
export interface Transition { id: string; from: string[]; to: string[]; trigger: string; channel: string }

const START = '[*]';
const plain = (s: string) => s.replace(/[`*"]/g, '').replace(/\s+/g, ' ').trim();

/** State names in one side of "From → To": `a`/`b`, notes in parentheses dropped, `—` or nothing = start/end. */
function states(side: string): string[] {
  const bare = side.replace(/\([^)]*\)/g, '').trim() || side.trim();
  return bare.split(/\s*\/\s*/).map(plain).map(s => (!s || /^([—–-]|\[\])$/.test(s) ? START : s));
}

/** Rows of the Transitions section(s). `a → b → c` is two arrows, `a ⇄ b` one each way, `→ same` a self-loop. */
export function parseTransitions(text: string): Transition[] {
  const out: Transition[] = [];
  let inside = false;
  for (const line of text.split('\n')) {
    if (/^## /.test(line)) { inside = /Transi/.test(line); continue; }
    const id = ROW_ID.exec(line)?.[1];
    if (!inside || !id || /\((?:removed on|removida em) /.test(line)) continue;
    const cells = line.split('|').map(c => c.trim());
    const [, , fromTo = '', trigger = '', channel = ''] = cells;
    const both = fromTo.includes('⇄');
    const parts = fromTo.split(/→|⇄/);
    for (let i = 0; i + 1 < parts.length; i++) {
      const from = states(parts[i]);
      const same = /^(same|mesmo|idem)$/i.test(plain(parts[i + 1]).replace(/\([^)]*\)/g, '').trim());
      const pairs: [string[], string[]][] = same ? from.map(s => [[s], [s]]) : [[from, states(parts[i + 1])]];
      for (const [f, t] of pairs) {
        out.push({ id, from: f, to: t, trigger: plain(trigger), channel: plain(channel) });
        if (both) out.push({ id, from: t, to: f, trigger: plain(trigger), channel: plain(channel) });
      }
    }
  }
  return out;
}

const cut = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + '…' : s);
/** Mermaid reads `#35;` as "#", and a bare `#`, `:` or `;` in a label can end it early. */
const label = (s: string) => plain(s.replace(/[:;<>{}|]/g, ' ')).replace(/#/g, '#35;');
const title = (doc: Doc) => plain(/^#\s+(.+)$/m.exec(doc.text)?.[1] ?? doc.name);
const nnOf = (name: string) => /(\d\d)-[^/]*\.md$/.exec(name)?.[1];

export function stateDiagram(doc: Doc): string {
  const ids = new Map<string, string>();
  const id = (s: string) => (s === START ? START : ids.get(s) ?? ids.set(s, `s${ids.size}`).get(s)!);
  const arrows: string[] = [];
  for (const t of parseTransitions(doc.text)) {
    for (const f of t.from) for (const to of t.to) {
      arrows.push(`    ${id(f)} --> ${id(to)}: ${label(`${t.id} · ${cut(t.trigger, 44)}${t.channel ? ` (${cut(t.channel, 12)})` : ''}`)}`);
    }
  }
  const decl = [...ids].map(([name, k]) => `    state "${label(name)}" as ${k}`);
  return ['stateDiagram-v2', ...decl, ...arrows].join('\n');
}

/**
 * One transition `NN#id` and the transitions linked to it in any machine (one hop of `neighbors`), each drawn with its
 * own states inside its machine. A whole machine with all its neighbors is too large to read; one transition is not.
 */
export function neighborDiagram(start: string, machineDocs: Doc[], flows: Doc[], allDocs: Doc[]): string | null {
  const byNn = new Map(machineDocs.map(d => [nnOf(d.name)!, d]));
  const parsed = new Map([...byNn].map(([k, d]) => [k, parseTransitions(d.text)]));
  const exists = (ref: string) => { const [m, t] = ref.split('#'); return !!parsed.get(m)?.some(x => x.id === t); };
  if (!exists(start)) return null;
  const drawn = new Map<string, Set<string>>();
  const draw = (ref: string) => { const [m, t] = ref.split('#'); (drawn.get(m) ?? drawn.set(m, new Set()).get(m)!).add(t); };
  draw(start);
  const links = new Map<string, string>();
  for (const n of neighbors(start, machineDocs, flows, allDocs).transitions) {
    if (!exists(n.ref)) continue;
    draw(n.ref);
    links.set(`${start} ${n.ref}`, /shares (\S+)/.exec(n.via)?.[1] ?? n.via);
  }
  const node = (m: string, tid: string) => `t${m}_${tid.replace(/\W/g, '_')}`;
  const lines = ['flowchart LR'];
  for (const [m, ids] of drawn) {
    const stateIds = new Map<string, string>();
    const sid = (s: string) => stateIds.get(s) ?? stateIds.set(s, `m${m}s${stateIds.size}`).get(s)!;
    lines.push(`  subgraph M${m}["${label(title(byNn.get(m)!))}"]`);
    const body: string[] = [];
    const seen = new Set<string>();
    for (const t of parsed.get(m)!) {
      if (!ids.has(t.id)) continue;
      if (!seen.has(t.id)) {
        seen.add(t.id);
        body.push(`    ${node(m, t.id)}{{"${label(`${m}#${t.id} · ${cut(t.trigger, 36)}${t.channel ? ` (${cut(t.channel, 12)})` : ''}`)}"}}`);
      }
      for (const f of t.from) body.push(`    ${sid(f)} --> ${node(m, t.id)}`);
      for (const to of t.to) body.push(`    ${node(m, t.id)} --> ${sid(to)}`);
    }
    for (const [name, k] of stateIds) lines.push(`    ${k}(["${name === START ? '●' : label(name)}"])`);
    lines.push(...new Set(body), '  end');
  }
  for (const [pair, why] of links) {
    const [a, b] = pair.split(' ').map(r => r.split('#'));
    lines.push(`  ${node(a[0], a[1])} -. "${label(cut(why, 48))}" .- ${node(b[0], b[1])}`);
  }
  const [sm, st] = start.split('#');
  lines.push(`  style ${node(sm, st)} stroke-width:3px`);
  return lines.join('\n');
}
