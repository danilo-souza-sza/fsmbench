// node conformance.ts — model checking + conformance of the real pipeline (Python + SQL on sqlite) with boundary data
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { conform, explore, formatDivergence, missingModelIds, ProcessDriver, randomScripts, unmodeledMachineIds } from '../../scripts/lib/index.mjs';
import { model } from './model.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
const machine = [{ name: '01-day-partition.md', text: readFileSync(join(DIR, 'docs/states/01-day-partition.md'), 'utf8') }];
const ids = [...missingModelIds(model, machine), ...unmodeledMachineIds(model, machine)];
console.log(`model × machine IDs: ${ids.join(', ') || 'match'}`);
if (ids.length) process.exitCode = 1;

const r = explore(model, { name: 'day', description: '', alphabet: model.externalEvents, maxExternal: 6 }, {
  maxDepth: 8, maxQueue: 2, maxStates: 200_000, historyEvents: new Set(), faults: { name: 'none', canDuplicate: () => false, canDrop: () => false }
});
console.log(`model checking: ${r.states} states, violations: ${r.violations.map(v => v.invariant).join(', ') || 'none'}`);
if (r.modelErrors.length) console.log(`  ✗ model error: ${r.modelErrors[0].message}`);
if (r.violations.length || r.modelErrors.length) process.exitCode = 1;

const deliveries = model.externalEvents.filter(e => e.startsWith('source.'));
// deliveries only while the source's contract allows them (the model's guard); repeated deliveries do happen
const scripts = randomScripts(model, model.externalEvents, { runs: 300, depth: 10, seed: 5, onlyWhenEnabled: deliveries });
for (const [name, sql, expectRevenueBug] of [
  ['shipped SQL', undefined, true],
  ['fixed SQL (models/daily_revenue_fixed.sql)', join(DIR, 'models/daily_revenue_fixed.sql'), false]
] as const) {
  const driver = new ProcessDriver('python3', ['driver_pipeline.py'], { cwd: DIR, env: { PYTHONPATH: join(DIR, '../../scripts/python'), ...(sql ? { DAILY_REVENUE_SQL: sql } : {}) } });
  try {
    const d = await conform(model, driver, scripts, c => model.observe(c), ['revenue', 'status']);
    console.log(`conformance (${name}): ${d ? formatDivergence(d) : 'code = model in 300 scripts'}`);
    // expected: the shipped SQL buckets by the UTC day (FINDINGS #1); the fixed one matches the model
    if ((d?.field === 'revenue') !== expectRevenueBug) { console.log('  ✗ different from expected'); process.exitCode = 1; }
  } finally {
    await driver.close();
  }
}
