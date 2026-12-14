/** TypeScript example: the code runs in the same process as the test (in-process driver, no JSON). */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { A, is, missingModelIds, region, transitions, withExternalDeliveries } from '../../src/formal/build';
import type { Model } from '../../src/formal/types';
import { explore } from '../../src/formal/explore';
import { reduceSlice } from '../../src/formal/reduce';
import { missingStates } from '../../src/checks/states';
import { loadMachinesAndFlows, trace } from '../../src/checks/trace';
import { conform, formatDivergence, randomScripts, type Driver } from '../../src/conformance/driver';
import { replay } from '../../src/conformance/replay';
import { Order, SCREEN } from './order';

const DIR = join(__dirname);

// --- Model (machine 01) -------------------------------------------------------------------------------------
const { list, t } = transitions();
t(['01#1'], 'order', 'open', 'paying', 'person.pays', undefined, A('gateway.confirms'));
t(['01#2'], 'order', ['open', 'paying'], 'cancelled', 'person.cancels');
t(['01#3'], 'order', 'paying', 'paid', 'gateway.confirms');
t(['01#3'], 'charge', 'NO', 'YES', 'gateway.confirms', is('order', 'paying'));
t(['01#4'], 'order', 'cancelled', 'refunded', 'gateway.confirms');

const orderModel: Model<{ status: string; charged: string }> = {
  regions: [region('order', '01', ['open', 'paying', 'paid', 'cancelled', 'refunded'], 'open'), region('charge', '01', ['NO', 'YES'], 'NO')],
  transitions: list,
  externalEvents: ['person.pays', 'person.cancels'],
  initial: () => ({ order: 'open', charge: 'NO' }),
  // screen = the text the person sees (machine column "What the person sees"), not the state name
  observe: c => ({ status: SCREEN[c.order as keyof typeof SCREEN], charged: String(c.charge === 'YES') }),
  invariants: [{ id: 'I1', description: 'cancelled is never charged', checkAt: 'always', fidelity: 'exact', holds: c => !['cancelled', 'refunded'].includes(c.order) || c.charge === 'NO' }]
};

/** In-process driver: each model event becomes a call to the real code. */
function orderDriver(): Driver {
  let o = new Order();
  const actions: Record<string, () => void> = { 'person.pays': () => o.pay(), 'person.cancels': () => o.cancel(), '>gateway.confirms': () => o.confirmation() };
  return {
    async reset() { o = new Order(); },
    async apply(e) { actions[e](); },
    async observe() { return { status: SCREEN[o.status], charged: String(o.charged) }; },
    async close() {}
  };
}

describe('TypeScript example: order with asynchronous confirmation', () => {
  it('docs: TS type states in the machine, flow pointing to existing transitions, model IDs in the machine', () => {
    const { machines, machineDocs, refs, pathRefs } = loadMachinesAndFlows(join(DIR, 'docs/states'), join(DIR, 'docs/flows'), /^\d\d-.*\.md$/);
    expect(missingStates(machineDocs[0].text, f => readFileSync(join(DIR, f), 'utf8')).missing).toEqual([]);
    expect(trace(machines, refs, pathRefs)).toEqual({ dangling: [], uncovered: [] });
    expect(missingModelIds(orderModel, machineDocs)).toEqual([]);
  });

  it('reduction: no state the person cannot tell apart; the screen never lies about the charge', () => {
    const { a } = reduceSlice(orderModel, { events: ['person.pays', 'person.cancels'] }, { business: ['order', 'charge'], screen: ['status'], truth: ['charged'] });
    expect(a.merges).toEqual([]);
    expect(a.decoding).toEqual([]);
  });

  it('reduction with deliveries as external events: sees "processing payment" and the refund', () => {
    const { a } = reduceSlice(withExternalDeliveries(orderModel), { events: ['person.pays', 'person.cancels', 'gateway.confirms'] },
      { business: ['order', 'charge'], screen: ['status'], truth: ['charged'] });
    expect(a.configs).toBe(5);
    expect(a.merges).toEqual([]);
    expect(a.decoding).toEqual([]);
  });

  it('model checking: I1 holds with a late, repeated or lost confirmation', () => {
    const r = explore(orderModel, { name: 'order', description: '', alphabet: ['person.pays', 'person.cancels'], maxExternal: 3 }, {
      maxDepth: 8, maxQueue: 3, maxStates: 10_000, historyEvents: new Set(), faults: { name: 'all', canDuplicate: () => true, canDrop: () => true }
    });
    expect(r.violations).toEqual([]);
  });

  it('replay of a model-checking trace ends in the configuration the explorer reported, with the same queue', async () => {
    // an invariant that is false on purpose, to get a trace with a duplicated and a lost confirmation
    const never = { ...orderModel, invariants: [{ ...orderModel.invariants[0], id: 'X', holds: (c: Record<string, string>) => c.order !== 'refunded' }, { ...orderModel.invariants[0], id: 'Y', checkAt: 'quiescent' as const, holds: (c: Record<string, string>) => c.order !== 'paying' }] };
    const { violations } = explore(never, { name: 'order', description: '', alphabet: ['person.pays', 'person.cancels'], maxExternal: 3 }, {
      maxDepth: 8, maxQueue: 3, maxStates: 10_000, historyEvents: new Set(), faults: { name: 'all', canDuplicate: () => true, canDrop: () => true }
    });
    expect(violations.map(v => v.invariant).sort()).toEqual(['X', 'Y']);
    for (const v of violations) {
      const r = await replay(never, v.trace, c => orderModel.observe(c));
      const last = r.steps[r.steps.length - 1];
      expect([last.config, [...last.pending].sort()]).toEqual([v.config, [...v.pendingAtEnd].sort()]);
    }
  });

  it('conformance: code = model in 300 scripts with out-of-order, repeated and unsolicited confirmation', async () => {
    const scripts = randomScripts(orderModel, ['person.pays', 'person.cancels'], {
      runs: 300, depth: 6, seed: 3, duplicate: 0.3, unsolicited: { events: ['gateway.confirms'], probability: 0.2 }
    });
    const d = await conform(orderModel, orderDriver(), scripts, c => orderModel.observe(c), ['status', 'charged']);
    expect(d && formatDivergence(d)).toBeNull();
  });
});
