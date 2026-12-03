// node conformance.ts — model IDs vs machine + model checking + conformance of the real TS code (in-process driver)
import { readFileSync } from 'node:fs';
import { conform, explore, formatDivergence, missingModelIds, randomScripts, unmodeledMachineIds, type Driver } from '../../scripts/lib/index.mjs';
import { model } from './model.ts';
import { Order, SCREEN } from './order.ts';

const machine = [{ nn: '01', text: readFileSync(new URL('./docs/states/01-order.md', import.meta.url), 'utf8') }];
const ids = [...missingModelIds(model, machine), ...unmodeledMachineIds(model, machine)];
console.log(`model IDs missing from the machine: ${missingModelIds(model, machine).join(', ') || 'none'}; machine transitions without model: ${unmodeledMachineIds(model, machine).join(', ') || 'none'}`);

const r = explore(model, { name: 'order', description: '', alphabet: ['person.pays', 'person.cancels'], maxExternal: 3 }, {
  maxDepth: 8, maxQueue: 3, maxStates: 10_000, historyEvents: new Set(), faults: { name: 'all', canDuplicate: () => true, canDrop: () => true }
});
console.log(`model checking: ${r.states} states, violations: ${r.violations.map(v => v.invariant).join(', ') || 'none'}`);

let o = new Order();
const actions: Record<string, () => void> = { 'person.pays': () => o.pay(), 'person.cancels': () => o.cancel(), '>gateway.confirms': () => o.confirmation() };
const driver: Driver = {
  async reset() { o = new Order(); },
  async apply(e) { actions[e](); },
  async observe() { return { status: SCREEN[o.status], charged: String(o.charged) }; },
  async close() {}
};
// order, repetition and a confirmation nobody asked for (forged webhook / gateway dashboard)
const scripts = randomScripts(model, ['person.pays', 'person.cancels'], {
  runs: 300, depth: 6, seed: 3, duplicate: 0.3, unsolicited: { events: ['gateway.confirms'], probability: 0.2 }
});
const d = await conform(model, driver, scripts, c => model.observe(c), ['status', 'charged']);
console.log(d ? formatDivergence(d) : 'conformance: code = model in 300 scripts');
if (ids.length || d || r.violations.length) process.exitCode = 1;
