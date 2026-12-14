/**
 * End-to-end Python example: verified documentation, reduction, model checking and conformance with the real Python
 * code (load.py) through the driver (driver_load.py). The three findings of docs/FINDINGS.md come out of here.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { missingStates } from '../../src/checks/states';
import { checkRefs } from '../../src/checks/symbols';
import { loadMachinesAndFlows, trace } from '../../src/checks/trace';
import { explore } from '../../src/formal/explore';
import { reduceSlice } from '../../src/formal/reduce';
import { missingModelIds, unmodeledMachineIds, withExternalDeliveries } from '../../src/formal/build';
import { conform, formatDivergence, ProcessDriver, randomScripts } from '../../src/conformance/driver';
import { replay, replayHtml } from '../../src/conformance/replay';
import { abstractLoad, loadModel } from './model';

const DIR = join(__dirname);
const read = (f: string) => { try { return readFileSync(join(DIR, f), 'utf8'); } catch { return null; } };

describe('example documentation', () => {
  it('machine covers the Python Enum states, flow points to existing transitions, citations match, model IDs match', () => {
    const { machines, machineDocs, refs, pathRefs } = loadMachinesAndFlows(join(DIR, 'docs/states'), join(DIR, 'docs/flows'), /^\d\d-.*\.md$/);
    expect(missingStates(machineDocs[0].text, read)).toEqual({ refs: ['load.py#PartitionState'], missing: [], unresolved: [], extra: [] });
    expect(trace(machines, refs, pathRefs)).toEqual({ dangling: [], uncovered: [] });
    expect(missingModelIds(loadModel, machineDocs)).toEqual([]);
    expect(unmodeledMachineIds(loadModel, machineDocs)).toEqual([]);
    const r = checkRefs(machineDocs, { files: ['load.py'], readFile: read });
    expect(r.problems).toEqual([]);
    expect(r.total).toBeGreaterThan(5);
  });
});

describe('reduction (simplify before coding)', () => {
  it('FINDINGS #3: "failed" with 0 or with 10 partial rows is the same screen for the operator', () => {
    // The reduction delivers every message before stopping; to see the failure IN BETWEEN batches, deliveries become
    // external events of this slice (the model without A emissions)
    const { a } = reduceSlice(withExternalDeliveries(loadModel), { events: ['job.starts', 'job.fails', 'source.batch.1', 'source.batch.2'] },
      { business: ['partition', 'batch_1', 'batch_2'], screen: ['state'], truth: ['rows'] });
    expect(a.classes).toBeLessThan(a.configs);
    expect(a.decoding.some(p => p.differ.includes('rows') && p.configA.partition === 'failed')).toBe(true);
  });
});

describe('model checking (out-of-order, repeated and lost deliveries)', () => {
  const run = (canDrop: boolean) => explore(loadModel, { name: 'load', description: '', alphabet: ['job.starts', 'job.fails'], maxExternal: 4 }, {
    maxDepth: 12, maxQueue: 4, maxStates: 50_000, historyEvents: new Set(),
    faults: { name: canDrop ? 'drop' : 'duplicate', canDuplicate: () => true, canDrop: () => canDrop }
  });

  it('I1 holds even with repeated and out-of-order batches (the specification deduplicates)', () => {
    const r = run(false);
    expect(r.truncated).toBe(false);
    expect(r.violations.filter(v => v.invariant === 'I1')).toEqual([]);
  });

  it('FINDINGS #2: a lost batch leaves the load stuck in "loading" (I2)', () => {
    const v = run(true).violations.find(v => v.invariant === 'I2');
    expect(v?.causes.some(c => c.startsWith('drop'))).toBe(true);
  });
});

describe('conformance with the real Python code', () => {
  let driver: ProcessDriver;
  beforeAll(() => {
    driver = new ProcessDriver('python3', ['driver_load.py'], { cwd: DIR, env: { PYTHONPATH: join(DIR, '../../python') } });
  });
  afterAll(async () => { await driver.close(); });

  it('conformance: a single attempt (no failure), batches in any order: code = model in 200 scripts', async () => {
    const scripts = randomScripts(loadModel, ['job.starts'], { runs: 200, depth: 6, seed: 7 });
    const d = await conform(loadModel, driver, scripts, abstractLoad, ['state', 'rows']);
    expect(d && formatDivergence(d)).toBeNull();
  });

  // FINDINGS #1: defect left in the code on purpose. When fixed, this test starts failing: turn it into a normal `it`.
  it.fails('FINDINGS #1: a repeated delivery, or a late batch from the previous attempt, counts twice', async () => {
    const scripts = randomScripts(loadModel, ['job.starts', 'job.fails'], { runs: 200, depth: 10, seed: 7, duplicate: 0.3 });
    const d = await conform(loadModel, driver, scripts, abstractLoad, ['state', 'rows']);
    expect(d && formatDivergence(d)).toBeNull();
  });

  it('replay: the divergence of FINDINGS #1 step by step, model next to code, as one HTML page', async () => {
    const scripts = randomScripts(loadModel, ['job.starts', 'job.fails'], { runs: 200, depth: 10, seed: 7, duplicate: 0.3 });
    const d = (await conform(loadModel, driver, scripts, abstractLoad, ['state', 'rows']))!;
    const r = await replay(loadModel, d.script, abstractLoad, driver);
    // the page stops where conformance stopped, on the same field and values
    const last = r.steps[d.at];
    expect(r.steps.findIndex(s => s.differs.length)).toBe(d.at);
    expect([last.differs, last.model[d.field], last.code![d.field]]).toEqual([[d.field], d.model, d.code]);
    expect(last.fired).toEqual([]); // the model ignores the repeated batch (01#7 is modeled by absence)
    const html = replayHtml('Load: repeated batch', r, { labels: {
      'job.starts': 'The job starts', 'source.batch.1': 'Batch 1 arrives', 'source.batch.2': 'Batch 2 arrives',
      partition: 'Partition of the day', batch_1: 'Batch 1 received?', batch_2: 'Batch 2 received?', rows: 'Rows in the table', state: 'Status shown', '*=NO': 'no', '*=YES': 'yes'
    } });
    expect(html).toContain('"batch_2":"Batch 2 received?"');
    expect(html).toContain('"differs":["rows"]');
    if (process.env.FSMBENCH_REPLAY_OUT) writeFileSync(process.env.FSMBENCH_REPLAY_OUT, html);
  });
});
