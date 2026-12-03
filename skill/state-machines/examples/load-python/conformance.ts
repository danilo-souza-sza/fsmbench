// node conformance.ts — model checking + conformance of the real Python code (load.py) through the JSON driver
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { conform, explore, formatDivergence, missingModelIds, ProcessDriver, randomScripts, unmodeledMachineIds, type Divergence } from '../../scripts/lib/index.mjs';
import { abstractLoad, loadModel } from './model.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
const machine = [{ name: '01-partition.md', text: readFileSync(join(DIR, 'docs/states/01-partition.md'), 'utf8') }];
const ids = [...missingModelIds(loadModel, machine), ...unmodeledMachineIds(loadModel, machine)];
console.log(`model × machine IDs: ${ids.join(', ') || 'match'}`);
if (ids.length) process.exitCode = 1;
// known defects (FINDINGS) = expected violations; one disappeared (fixed) or another appeared → fail, update the list
const EXPECTED: Record<string, string[]> = { 'with duplication': [], 'with loss': ['I2'] };
for (const lose of [false, true]) {
  const r = explore(loadModel, { name: 'load', description: '', alphabet: ['job.starts', 'job.fails'], maxExternal: 4 }, {
    maxDepth: 12, maxQueue: 4, maxStates: 50_000, historyEvents: new Set(), faults: { name: lose ? 'drop' : 'duplicate', canDuplicate: () => true, canDrop: () => lose }
  });
  const scenario = lose ? 'with loss' : 'with duplication', broken = [...new Set(r.violations.map(v => v.invariant))].sort();
  console.log(`model checking (${scenario}): broken invariants: ${broken.join(', ') || 'none'}`);
  if (broken.join() !== EXPECTED[scenario].join()) { console.log(`  ✗ expected: ${EXPECTED[scenario].join(', ') || 'none'}`); process.exitCode = 1; }
}
const driver = new ProcessDriver('python3', ['driver_load.py'], { cwd: DIR, env: { PYTHONPATH: join(DIR, '../../scripts/python') } });
// Known defect (FINDINGS #1): the code counts more rows than the model. Match the exact symptom, not just the field.
const finding1 = (d: Divergence) => d.field === 'rows' && Number(d.code) > Number(d.model);
try {
  for (const [name, alphabet, opts, expectFinding1] of [
    ['one attempt, batches in any order', ['job.starts'], { runs: 200, depth: 6, seed: 7 }, false],
    ['with failure, retry and repeated batch', ['job.starts', 'job.fails'], { runs: 200, depth: 10, seed: 7, duplicate: 0.3 }, true]
  ] as const) {
    const known: Divergence[] = [];
    const d = await conform(loadModel, driver, randomScripts(loadModel, [...alphabet], opts), abstractLoad, ['state', 'rows'],
      { known: finding1, onKnown: k => known.push(k) });
    console.log(`conformance (${name}): ${d ? formatDivergence(d) : 'no new divergence'}; finding #1 in ${known.length} scripts`);
    if (known[0]) console.log(`  example of finding #1: ${formatDivergence(known[0])}`);
    // new divergence → fail; finding #1 gone where it was expected → it was fixed: update FINDINGS and this list
    if (d || (known.length > 0) !== expectFinding1) { console.log('  ✗ different from expected'); process.exitCode = 1; }
  }
} finally {
  await driver.close();
}
