// node conformance.ts — schedule model from the DAG config + conformance of the dbt models (sqlite) with boundary data
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { conform, explore, formatDivergence, formatTrace, missingModelIds, ProcessDriver, randomScripts, unmodeledMachineIds, type Model } from '../../scripts/lib/index.mjs';
import { config, scheduleModel, sqlModel } from './model.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
const machine = [{ name: '01-day-partition.md', text: readFileSync(join(DIR, 'docs/states/01-day-partition.md'), 'utf8') }];
const both = { transitions: [...scheduleModel({ ...config, catchup: true }).transitions, ...sqlModel.transitions] };
const ids = [...missingModelIds(both, machine), ...unmodeledMachineIds(both, machine)];
console.log(`model × machine IDs: ${ids.join(', ') || 'match'}`);
if (ids.length) process.exitCode = 1;

const run = (m: Model<any>) => explore(m, { name: 'schedule', description: '', alphabet: m.externalEvents, maxExternal: 6 }, {
  maxDepth: 8, maxQueue: 1, maxStates: 50_000, historyEvents: new Set(), faults: { name: 'none', canDuplicate: () => false, canDrop: () => false }
});
console.log(`DAG config: catchup=${config.catchup}, lateness_days=${config.lateness}`);
for (const [name, catchup, expectI2] of [['as configured', config.catchup, !config.catchup], ['with catchup=True', true, false]] as const) {
  const r = run(scheduleModel({ ...config, catchup }));
  if (r.modelErrors.length) { console.log(`  ✗ model error: ${r.modelErrors[0].message}`); process.exitCode = 1; }
  const v = r.violations.find(x => x.invariant === 'I2');
  console.log(`model checking (${name}): ${v ? `I2 broken: ${formatTrace(v.trace).join(' → ')}` : 'no violation'}`);
  if (Boolean(v) !== expectI2) { console.log('  ✗ different from expected'); process.exitCode = 1; }
}

const driver = new ProcessDriver('python3', ['driver_dbt.py'], { cwd: DIR, env: { PYTHONPATH: join(DIR, '../../scripts/python') } });
try {
  const d = await conform(sqlModel, driver, randomScripts(sqlModel, sqlModel.externalEvents, { runs: 200, depth: 10, seed: 9 }), c => sqlModel.observe(c), ['revenue']);
  console.log(`conformance (dbt models on sqlite): ${d ? formatDivergence(d) : 'code = model in 200 scripts'}`);
  if (d) process.exitCode = 1;
} finally {
  await driver.close();
}
