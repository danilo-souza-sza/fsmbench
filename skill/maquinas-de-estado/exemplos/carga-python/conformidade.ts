// node conformidade.ts — verificação de modelo + conformidade do código Python real (carga.py) pelo driver JSON
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { conform, explore, formatDivergence, ProcessDriver, randomScripts } from '../../scripts/lib/index.mjs';
import { abstractCarga, cargaModel } from './model.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
for (const perde of [false, true]) {
  const r = explore(cargaModel, { name: 'carga', description: '', alphabet: ['job.inicia', 'job.falha'], maxExternal: 4 }, {
    maxDepth: 12, maxQueue: 4, maxStates: 50_000, historyEvents: new Set(), faults: { name: perde ? 'perde' : 'duplica', canDuplicate: () => true, canDrop: () => perde }
  });
  console.log(`verificação de modelo (${perde ? 'com perda' : 'com duplicação'}): invariantes quebradas: ${[...new Set(r.violations.map(v => v.invariant))].join(', ') || 'nenhuma'}`);
}
const driver = new ProcessDriver('python3', ['driver_carga.py'], { cwd: DIR, env: { PYTHONPATH: join(DIR, '../../scripts/python') } });
try {
  for (const [nome, alfabeto, opts] of [
    ['uma tentativa, lotes em qualquer ordem', ['job.inicia'], { runs: 200, depth: 6, seed: 7 }],
    ['com falha, nova tentativa e lote repetido', ['job.inicia', 'job.falha'], { runs: 200, depth: 10, seed: 7, duplicate: 0.3 }]
  ] as const) {
    const d = await conform(cargaModel, driver, randomScripts(cargaModel, [...alfabeto], opts), abstractCarga, ['estado', 'linhas']);
    console.log(`conformidade (${nome}): ${d ? formatDivergence(d) : 'código = modelo'}`);
  }
} finally {
  await driver.close();
}
