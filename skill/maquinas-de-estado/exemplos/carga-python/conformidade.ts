// node conformidade.ts — verificação de modelo + conformidade do código Python real (carga.py) pelo driver JSON
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { conform, explore, formatDivergence, ProcessDriver, randomScripts } from '../../scripts/lib/index.mjs';
import { abstractCarga, cargaModel } from './model.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
// defeitos conhecidos (ACHADOS) = violações esperadas; sumiu uma (corrigida) ou apareceu outra → falha, atualize a lista
const ESPERADAS: Record<string, string[]> = { 'com duplicação': [], 'com perda': ['I2'] };
for (const perde of [false, true]) {
  const r = explore(cargaModel, { name: 'carga', description: '', alphabet: ['job.inicia', 'job.falha'], maxExternal: 4 }, {
    maxDepth: 12, maxQueue: 4, maxStates: 50_000, historyEvents: new Set(), faults: { name: perde ? 'perde' : 'duplica', canDuplicate: () => true, canDrop: () => perde }
  });
  const cenario = perde ? 'com perda' : 'com duplicação', quebradas = [...new Set(r.violations.map(v => v.invariant))].sort();
  console.log(`verificação de modelo (${cenario}): invariantes quebradas: ${quebradas.join(', ') || 'nenhuma'}`);
  if (quebradas.join() !== ESPERADAS[cenario].join()) { console.log(`  ✗ esperado: ${ESPERADAS[cenario].join(', ') || 'nenhuma'}`); process.exitCode = 1; }
}
const driver = new ProcessDriver('python3', ['driver_carga.py'], { cwd: DIR, env: { PYTHONPATH: join(DIR, '../../scripts/python') } });
try {
  // divergência esperada: campo que diverge por causa do achado #1 (lote contado duas vezes), ou null
  for (const [nome, alfabeto, opts, esperada] of [
    ['uma tentativa, lotes em qualquer ordem', ['job.inicia'], { runs: 200, depth: 6, seed: 7 }, null],
    ['com falha, nova tentativa e lote repetido', ['job.inicia', 'job.falha'], { runs: 200, depth: 10, seed: 7, duplicate: 0.3 }, 'linhas']
  ] as const) {
    const d = await conform(cargaModel, driver, randomScripts(cargaModel, [...alfabeto], opts), abstractCarga, ['estado', 'linhas']);
    console.log(`conformidade (${nome}): ${d ? formatDivergence(d) : 'código = modelo'}`);
    if ((d?.field ?? null) !== esperada) { console.log(`  ✗ esperado: ${esperada ?? 'código = modelo'}`); process.exitCode = 1; }
  }
} finally {
  await driver.close();
}
