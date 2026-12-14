/**
 * Step-by-step replay of ONE run, for a person to look at: a divergence script (conformance) or a violation trace
 * (model checking). `replay` re-runs it on the model (and on the code, when a driver is given) and records, after
 * every step, the state of each region, the transitions fired, the messages still to be delivered and the observed
 * fields of the model next to the code's. `replayHtml` turns that into one self-contained HTML file (no server, no
 * dependency) with back/forward buttons.
 */
import type { Config, Model } from '../formal/types';
import { step } from '../formal/types';
import type { TraceStep } from '../formal/explore';
import type { Driver } from './driver';

type Kind = TraceStep['kind'];
export interface ReplayStep {
  kind: Kind;
  event: string;
  /** 'NN#id region: from → to' of each transition fired (empty = the event was ignored). */
  fired: string[];
  config: Config;
  /** A messages this step asked for. */
  emitted: string[];
  /** A delivery of a message nobody was waiting for: repeated, or never requested. */
  unsolicited: boolean;
  /** A messages requested and not delivered yet, after this step. */
  pending: string[];
  model: Record<string, string>;
  /** What the code shows after the same step (conformance only). */
  code?: Record<string, string>;
  /** Fields where model and code differ at this step. */
  differs: string[];
}
export interface Replay { regions: { name: string; machine: string; states: string[] }[]; initial: Config; steps: ReplayStep[]; error?: string }

/**
 * `run` = a conformance script (`'event'`, `'>delivered event'`) or a model-checking trace. With `driver`, the same
 * script runs on the code and each step carries its observation; only conformance scripts can run on the code.
 */
export async function replay<O>(
  model: Model<O>, run: string[] | TraceStep[], abstractModel: (c: Config) => Record<string, string>, driver?: Driver
): Promise<Replay> {
  const items = run.map(r => (typeof r === 'string' ? (r.startsWith('>') ? { kind: 'deliver' as Kind, event: r.slice(1) } : { kind: 'external' as Kind, event: r }) : r));
  let code: Record<string, string>[] = [];
  let error: string | undefined;
  if (driver) {
    const script = run.filter((r): r is string => typeof r === 'string');
    if (script.length !== run.length) throw new Error('a model-checking trace cannot run on the code: pass a conformance script');
    if (driver.runScript) ({ states: code, error } = await driver.runScript(script));
    else {
      await driver.reset();
      for (const e of script) {
        try { await driver.apply(e); } catch (err) { error = (err as Error).message; break; }
        code.push(await driver.observe());
      }
    }
  }
  let c = model.initial();
  const pending: string[] = [];
  const take = (e: string) => { const i = pending.indexOf(e); if (i >= 0) pending.splice(i, 1); };
  const steps: ReplayStep[] = items.map(({ kind, event }, i) => {
    let fired: string[] = [];
    let emitted: string[] = [];
    const unsolicited = kind === 'deliver' && !pending.includes(event);
    // same meaning as the explorer: 'duplicate' adds a second copy to the queue, 'drop' removes one; neither is applied
    if (kind === 'duplicate') pending.push(event);
    else {
      if (kind !== 'external' && kind !== 'setup') take(event);
      if (kind !== 'drop') {
        const r = step(model as Model<unknown>, c, event);
        fired = r.fired.map(t => `${t.ids.join(', ') || '(no id)'} ${t.region}: ${t.from} → ${t.to}`);
        c = r.config;
        emitted = r.pending;
        pending.push(...emitted);
      }
    }
    const m = abstractModel(c);
    const k = code[i];
    return { kind, event, fired, emitted, unsolicited, config: c, pending: [...pending], model: m, code: k, differs: k ? Object.keys({ ...m, ...k }).filter(f => m[f] !== k[f]) : [] };
  });
  return { regions: model.regions.map(r => ({ name: r.name, machine: r.machine, states: r.states })), initial: model.initial(), steps, error };
}

const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

/**
 * One HTML file. The whole run is drawn as a timing diagram, the way a test bench shows signals: one column per
 * step, one lane per region that changes, a line per message from the step that asked for it to the step that
 * delivered it, and what the person sees (model next to code). What is wrong is in red: the step where model and code
 * differ, a message that never arrives, a delivery nobody was waiting for.
 *  - `problem`: the sentence shown on top (e.g. the broken rule); without it the page writes one from the first
 *    difference between model and code.
 *  - `labels`: plain words for the model's names, which are short codes a reader cannot guess. Keys: a region, event
 *    or field name (`d1`), one value of it (`d1=DELIVERED`), or a value wherever it appears (`*=NO`). The page shows
 *    the label and keeps the model's name in the tooltip and in the step detail.
 */
export function replayHtml(title: string, r: Replay, opts: { problem?: string; labels?: Record<string, string> } = {}): string {
  // "</" must not close the script tag early
  const json = (v: unknown) => JSON.stringify(v ?? null).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1b22;--dim:#6b6a75;--line:#d9d8e0;--seg:#eeedf3;--on:#5b3fd6;--sel:#5b3fd61a;--bad:#b3261e;--badbg:#fdecea;--warn:#8a5a00}
@media (prefers-color-scheme:dark){:root{--bg:#17161c;--fg:#eceaf4;--dim:#9a98a8;--line:#3a3846;--seg:#2a2833;--on:#9b86ff;--sel:#9b86ff26;--bad:#ff8a80;--badbg:#3b1f1d;--warn:#ffc46b}}
body{margin:0;padding:20px;background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,sans-serif}
h1{font-size:18px;margin:0 0 10px}h2{font-size:13px;margin:18px 0 6px;color:var(--dim);text-transform:uppercase;letter-spacing:.05em}
#problem{border-left:4px solid var(--bad);background:var(--badbg);padding:10px 14px;margin:0 0 14px;border-radius:0 6px 6px 0}
#problem b{color:var(--bad)}#problem div{margin-top:2px}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px}
button{font:inherit;padding:8px 14px;min-height:40px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--fg);cursor:pointer}
button:disabled{opacity:.4;cursor:default}
#wrap{overflow-x:auto;border:1px solid var(--line);border-radius:8px}
svg{display:block;font:13px system-ui,sans-serif}svg text{fill:var(--fg)}
.dim{fill:var(--dim)}.lbl{font-weight:600}.sec{fill:var(--dim);font-size:11px;letter-spacing:.06em}
.seg{fill:var(--seg)}.chg{fill:var(--on)}.grid{stroke:var(--line)}.sel{fill:var(--sel)}.badcol{fill:var(--badbg)}
.msg{stroke:var(--on);stroke-width:2;fill:none}.wait{stroke-dasharray:5 4;opacity:.6}.dot{fill:var(--on)}
.badline{stroke:var(--bad);stroke-width:2;stroke-dasharray:5 4;fill:none}svg text.bad{fill:var(--bad);font-weight:600}.badfill{fill:var(--badbg);stroke:var(--bad)}
svg text.warn{fill:var(--warn);font-weight:600}.hit{fill:transparent;cursor:pointer}
.bad{color:var(--bad)}table{border-collapse:collapse}td,th{padding:4px 12px 4px 0;text-align:left;border-top:1px solid var(--line)}
tr.bad td{background:var(--badbg);color:var(--bad);font-weight:600}
details{margin-top:8px}summary{cursor:pointer;color:var(--dim);padding:6px 0}
</style></head><body>
<h1>${esc(title)}</h1>
<div id="problem" hidden></div>
<div class="bar"><button id="prev">← Back</button><button id="next">Forward →</button><span id="pos" aria-live="polite"></span></div>
<div id="wrap"></div>
<details><summary id="idle"></summary><div id="still"></div></details>
<h2>What happened in this step</h2><div id="what"></div>
<h2>Waiting to be delivered</h2><div id="pending"></div>
<h2 id="sees">What the person sees</h2><table id="fields"></table>
<script>
const R = ${json(r)}, PROBLEM = ${json(opts.problem)}, LAB = ${json(opts.labels ?? {})};
const name = k => LAB[k] || k;
const val = (owner, v) => LAB[owner + '=' + v] || LAB['*=' + v] || String(v);
const both = k => LAB[k] ? LAB[k] + ' (' + k + ')' : k;
// the label on screen, the model's own name on hover
const tip = (node, k) => { if (LAB[k]) node.append(sv('title', {}, k)); return node; };
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const sv = (tag, attrs, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
const cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const VERB = { external: '', setup: '(setup) ', deliver: 'delivered: ', duplicate: 'DUPLICATED in the queue: ', drop: 'LOST: ' };
const N = R.steps.length, hasCode = R.steps.some(s => s.code);
const firstBad = R.steps.findIndex(s => s.differs.length);
// a large model has dozens of regions and a run touches a few: only the ones that change get a lane
const moves = g => R.steps.some(s => s.config[g.name] !== R.initial[g.name]);
const lanes = R.regions.filter(moves), idle = R.regions.filter(g => !moves(g));
const fieldNames = N ? Object.keys(Object.assign({}, R.steps[0].model, R.steps[0].code || {})) : [];
const fields = fieldNames.filter(f => R.steps.some(s => s.differs.includes(f) || s.model[f] !== R.steps[0].model[f]));
// one line per message: from the step that asked for it to the step that delivered (or lost) it
const arcs = [];
R.steps.forEach((s, i) => {
  if (s.kind === 'deliver' || s.kind === 'drop') { const a = arcs.find(a => a.event === s.event && a.to == null); if (a) { a.to = i; a.lost = s.kind === 'drop'; } }
  if (s.kind === 'duplicate') arcs.push({ event: s.event, from: i, to: null, copy: true });
  s.emitted.forEach(e => arcs.push({ event: e, from: i, to: null }));
});
// a conformance script stops at the divergence, so a message still in transit is normal there; in a model-checking
// trace the run is over, and a message that never arrived is usually the cause
const never = hasCode ? [] : arcs.filter(a => a.to == null), again = R.steps.map((s, i) => s.unsolicited ? i : -1).filter(i => i >= 0);

const notes = [];
if (PROBLEM) notes.push(PROBLEM);
if (firstBad >= 0) { const s = R.steps[firstBad]; notes.push('Step ' + (firstBad + 1) + ' (' + name(s.event) + '): model and code differ. ' + s.differs.map(f => name(f) + ': model ' + val(f, s.model[f]) + ', code ' + val(f, s.code[f])).join('; ') + '.'); }
if (R.error) notes.push('The code threw: ' + R.error);
if (notes.length) {
  // hints, not verdicts: they point at where to look in the drawing
  again.forEach(i => notes.push('Look at step ' + (i + 1) + ': ' + name(R.steps[i].event) + ' is delivered with nobody waiting for it (repeated or never requested).'));
  never.forEach(a => notes.push('Look at ' + name(a.event) + ': requested at step ' + (a.from + 1) + ' and never delivered.'));
  $('problem').hidden = false;
  $('problem').append(el('b', 'What is wrong'), ...notes.map(n => el('div', n)));
}

const longest = Math.max(0, ...R.regions.filter(moves).map(g => name(g.name).length), ...fields.map(f => name(f).length), ...arcs.map(a => name(a.event).length));
const L = Math.min(340, Math.max(170, longest * 7.4 + 50)), W = 170, HEAD = 68, CH = Math.floor((L - 50) / 7.4);
// an event label in up to two lines of the column
const twoLines = t => { if (t.length <= 21) return [t]; const i = t.lastIndexOf(' ', 21); return i > 6 ? [t.slice(0, i), cut(t.slice(i + 1), 21)] : [cut(t, 21)]; };
const ROW = 34, MSG = 26, PAD = 8;
const colX = c => L + c * W;                      // column 0 = start, column i + 1 = step i
const yMsg = HEAD + 22, yLanes = yMsg + arcs.length * MSG + (arcs.length ? 30 : 0), ySees = yLanes + lanes.length * ROW + 30;
const HEIGHT = ySees + fields.length * ROW + PAD, WIDTH = colX(N + 1) + 150;
const svg = sv('svg', { width: WIDTH, height: HEIGHT, viewBox: '0 0 ' + WIDTH + ' ' + HEIGHT, role: 'img', 'aria-label': 'Timing diagram of the run: one column per step, one lane per machine region' });
const marker = sv('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' });
marker.append(sv('path', { d: 'M0,0 L10,5 L0,10 z', class: 'dot' })); const defs = sv('defs', {}); defs.append(marker); svg.append(defs);
if (firstBad >= 0) svg.append(sv('rect', { x: colX(firstBad + 1), y: 0, width: W, height: HEIGHT, class: 'badcol' }));
const sel = sv('rect', { y: 0, width: W, height: HEIGHT, class: 'sel' }); svg.append(sel);
for (let c = 0; c <= N; c++) {
  const s = R.steps[c - 1], bad = c > 0 && c - 1 === firstBad;
  svg.append(sv('line', { x1: colX(c), y1: 0, x2: colX(c), y2: HEIGHT, class: 'grid' }));
  svg.append(sv('text', { x: colX(c) + 8, y: 20, class: bad ? 'bad' : 'dim' }, c ? 'Step ' + c : 'Start'));
  if (s) {
    const t = sv('text', { class: 'lbl' + (bad ? ' bad' : '') });
    twoLines((s.kind === 'deliver' ? '▶ ' : s.kind === 'drop' ? '✗ ' : s.kind === 'duplicate' ? '×2 ' : '') + name(s.event)).forEach((line, n) => t.append(sv('tspan', { x: colX(c) + 8, y: 40 + n * 16 }, line)));
    t.append(sv('title', {}, VERB[s.kind] + s.event)); svg.append(t);
  }
}
svg.append(sv('line', { x1: 0, y1: HEAD, x2: WIDTH, y2: HEAD, class: 'grid' }));
if (arcs.length) svg.append(sv('text', { x: 10, y: yMsg - 6, class: 'sec' }, 'MESSAGES IN TRANSIT'));
arcs.forEach((a, k) => {
  const y = yMsg + k * MSG + 12, x1 = colX(a.from + 1) + W / 2, open = a.to == null, x2 = open ? colX(N + 1) + 6 : colX(a.to + 1) + W / 2;
  const red = a.lost || (open && !hasCode);
  svg.append(tip(sv('text', { x: 10, y: y + 4, class: red ? 'bad' : '' }, cut(name(a.event) + (a.copy ? ' (copy)' : ''), CH + 4)), a.event));
  svg.append(sv('circle', { cx: x1, cy: y, r: 4, class: 'dot' }));
  svg.append(sv('line', Object.assign({ x1: x1, y1: y, x2: x2, y2: y, class: red ? 'badline' : open ? 'msg wait' : 'msg' }, open || a.lost ? {} : { 'marker-end': 'url(#arrow)' })));
  if (open) svg.append(sv('text', { x: x2 + 6, y: y + 4, class: red ? 'bad' : 'dim' }, red ? 'never delivered' : 'still in transit'));
  if (a.lost) svg.append(sv('text', { x: x2 + 6, y: y + 4, class: 'bad' }, '✗ lost'));
});
again.forEach(i => svg.append(sv('text', { x: colX(i + 1) + 8, y: yMsg - 6, class: 'warn' }, 'nobody was waiting')));
svg.append(sv('text', { x: 10, y: yLanes - 8, class: 'sec' }, 'STATE OF EACH MACHINE'));
lanes.forEach((g, k) => {
  const y = yLanes + k * ROW;
  svg.append(tip(sv('text', { x: 10, y: y + 21, class: 'lbl' }, cut(name(g.name), CH)), g.name));
  svg.append(sv('text', { x: L - 8, y: y + 21, class: 'dim', 'text-anchor': 'end' }, g.machine));
  // one bar per stretch of steps in the same state; the bar that starts at a step means "changed here"
  for (let c = 0; c <= N;) {
    const v = c ? R.steps[c - 1].config[g.name] : R.initial[g.name];
    let e = c + 1; while (e <= N && R.steps[e - 1].config[g.name] === v) e++;
    svg.append(sv('rect', { x: colX(c) + 3, y: y + 4, width: (e - c) * W - 6, height: ROW - 8, rx: 5, class: 'seg' }));
    if (c) svg.append(sv('rect', { x: colX(c) + 3, y: y + 4, width: 5, height: ROW - 8, rx: 2, class: 'chg' }));
    svg.append(tip(sv('text', { x: colX(c) + 14, y: y + 21 }, cut(val(g.name, v), (e - c) * 21 - 2)), g.name + '=' + v));
    c = e;
  }
});
if (fields.length) svg.append(sv('text', { x: 10, y: ySees - 8, class: 'sec' }, 'WHAT THE PERSON SEES' + (hasCode ? ' (MODEL / CODE)' : '')));
fields.forEach((f, k) => {
  const y = ySees + k * ROW;
  svg.append(tip(sv('text', { x: 10, y: y + 21, class: 'lbl' }, cut(name(f), CH + 4)), f));
  R.steps.forEach((s, i) => {
    const bad = s.differs.includes(f), same = i > 0 && R.steps[i - 1].model[f] === s.model[f] && !bad && !R.steps[i - 1].differs.includes(f);
    if (bad) svg.append(sv('rect', { x: colX(i + 1) + 3, y: y + 4, width: W - 6, height: ROW - 8, rx: 5, class: 'badfill' }));
    if (!same) svg.append(sv('text', { x: colX(i + 1) + 12, y: y + 21, class: bad ? 'bad' : '' }, cut(bad ? val(f, s.model[f]) + ' ≠ ' + val(f, s.code[f]) : val(f, s.model[f]), 20)));
  });
});
for (let c = 0; c <= N; c++) { const hit = sv('rect', { x: colX(c), y: 0, width: W, height: HEIGHT, class: 'hit' }); hit.onclick = () => show(c - 1); svg.append(hit); }
$('wrap').append(svg);
$('idle').textContent = idle.length + ' region(s) that never change in this run';
$('idle').parentElement.hidden = !idle.length;
$('still').textContent = idle.map(g => name(g.name) + ' = ' + val(g.name, R.initial[g.name])).join(' · ');
if (hasCode) $('sees').textContent += ': model × code';

let at = -1; // -1 = before the first event
function show(i) {
  at = Math.max(-1, Math.min(N - 1, i));
  const s = R.steps[at];
  $('prev').disabled = at < 0; $('next').disabled = at === N - 1;
  $('pos').textContent = at < 0 ? 'Start' : 'Step ' + (at + 1) + ' of ' + N;
  sel.setAttribute('x', colX(at + 1));
  // scroll only when the step is out of sight, so the lane names on the left stay visible in a short run
  const box = $('wrap'), x = colX(at + 1);
  if (x + W > box.scrollLeft + box.clientWidth) box.scrollLeft = x + W - box.clientWidth; else if (x < box.scrollLeft + L) box.scrollLeft = Math.max(0, x - L);
  $('what').replaceChildren(...(!s ? [el('div', 'Nothing yet: every machine is in its initial state.')] : [
    el('div', VERB[s.kind] + both(s.event) + (s.unsolicited ? ' (nobody was waiting for it)' : '')),
    ...(s.fired.length ? s.fired.map(f => el('div', '→ ' + f)) : [el('div', s.kind === 'duplicate' || s.kind === 'drop' ? 'Nothing is applied in this step.' : 'No transition fired: the event was ignored.')]),
    ...(s.emitted.length ? [el('div', 'asks for: ' + s.emitted.map(both).join(', '))] : []),
    ...(s.differs.length ? [el('div', 'Model and code differ here: ' + s.differs.join(', '), 'bad')] : [])]));
  $('pending').textContent = s && s.pending.length ? s.pending.map(both).join(', ') : 'nothing';
  const rows = [], m = s ? s.model : null;
  if (m) {
    const head = el('tr'); head.append(el('th', 'Field'), el('th', 'Model'), ...(s.code ? [el('th', 'Code')] : [])); rows.push(head);
    for (const f of Object.keys(Object.assign({}, m, s.code || {}))) {
      const tr = el('tr', null, s.differs.includes(f) ? 'bad' : '');
      tr.append(el('td', both(f)), el('td', val(f, m[f])), ...(s.code ? [el('td', val(f, s.code[f]))] : [])); rows.push(tr);
    }
  }
  $('fields').replaceChildren(...rows);
}
$('prev').onclick = () => show(at - 1); $('next').onclick = () => show(at + 1);
addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); });
show(firstBad >= 0 ? firstBad : N - 1);
</script></body></html>
`;
}
