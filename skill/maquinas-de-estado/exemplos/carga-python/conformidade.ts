// node conformidade.ts — verificação de modelo + conformidade do código Python real (carga.py) pelo driver JSON
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { conform, explore, formatDivergence, missingModelIds, ProcessDriver, randomScripts, unmodeledMachineIds, type Divergence } from '../../scripts/lib/index.mjs';
import { abstractCarga, cargaModel } from './model.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
const maquina = [{ name: '01-particao.md', text: readFileSync(join(DIR, 'docs/estados/01-particao.md'), 'utf8') }];
const ids = [...missingModelIds(cargaModel, maquina), ...unmodeledMachineIds(cargaModel, maquina)];
console.log(`IDs modelo × máquina: ${ids.join(', ') || 'batem'}`);
if (ids.length) process.exitCode = 1;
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
// Defeito conhecido (ACHADOS #1): o código conta mais linhas que o modelo. Casar pelo sintoma exato, não só pelo campo.
const achado1 = (d: Divergence) => d.field === 'linhas' && Number(d.code) > Number(d.model);
try {
  for (const [nome, alfabeto, opts, esperaAchado1] of [
    ['uma tentativa, lotes em qualquer ordem', ['job.inicia'], { runs: 200, depth: 6, seed: 7 }, false],
    ['com falha, nova tentativa e lote repetido', ['job.inicia', 'job.falha'], { runs: 200, depth: 10, seed: 7, duplicate: 0.3 }, true]
  ] as const) {
    const conhecidas: Divergence[] = [];
    const d = await conform(cargaModel, driver, randomScripts(cargaModel, [...alfabeto], opts), abstractCarga, ['estado', 'linhas'],
      { known: achado1, onKnown: k => conhecidas.push(k) });
    console.log(`conformidade (${nome}): ${d ? formatDivergence(d) : 'nenhuma divergência nova'}; achado #1 em ${conhecidas.length} roteiros`);
    if (conhecidas[0]) console.log(`  exemplo do achado #1: ${formatDivergence(conhecidas[0])}`);
    // divergência nova → falha; achado #1 sumiu onde era esperado → foi corrigido: atualize ACHADOS e esta lista
    if (d || (conhecidas.length > 0) !== esperaAchado1) { console.log('  ✗ diferente do esperado'); process.exitCode = 1; }
  }
} finally {
  await driver.close();
}
