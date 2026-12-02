/**
 * Exemplo Python de ponta a ponta: documentação verificada, redução, verificação de modelo e conformidade com o
 * código Python real (carga.py) por meio do driver (driver_carga.py). Os três achados de docs/ACHADOS.md saem daqui.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { missingStates } from '../../src/checks/states';
import { checkRefs } from '../../src/checks/symbols';
import { loadMachinesAndFlows, trace } from '../../src/checks/trace';
import { explore } from '../../src/formal/explore';
import { reduceSlice } from '../../src/formal/reduce';
import { missingModelIds, withExternalDeliveries } from '../../src/formal/build';
import { conform, formatDivergence, ProcessDriver, randomScripts } from '../../src/conformance/driver';
import { abstractCarga, cargaModel } from './model';

const DIR = join(__dirname);
const read = (f: string) => { try { return readFileSync(join(DIR, f), 'utf8'); } catch { return null; } };

describe('documentação do exemplo', () => {
  it('máquina cobre os estados do Enum Python, fluxo aponta para transições que existem, citações batem', () => {
    const { machines, machineDocs, refs, pathRefs } = loadMachinesAndFlows(join(DIR, 'docs/estados'), join(DIR, 'docs/fluxos'), /^\d\d-.*\.md$/);
    expect(missingStates(machineDocs[0].text, read)).toEqual({ refs: ['carga.py#EstadoParticao'], missing: [], unresolved: [], extra: [] });
    expect(trace(machines, refs, pathRefs)).toEqual({ dangling: [], uncovered: [] });
    expect(missingModelIds(cargaModel, machineDocs)).toEqual([]);
    const r = checkRefs(machineDocs, { files: ['carga.py'], readFile: read });
    expect(r.problems).toEqual([]);
    expect(r.total).toBeGreaterThan(5);
  });
});

describe('redução (simplificar antes de codar)', () => {
  it('ACHADOS #3: "falhou" com 0 ou com 10 linhas parciais é a mesma tela para o operador', () => {
    // A redução entrega todas as mensagens antes de parar; para ver a falha NO MEIO dos lotes, as entregas viram
    // eventos externos desta fatia (o modelo sem as emissões A)
    const semEntregaAutomatica = withExternalDeliveries(cargaModel);
    const { a } = reduceSlice(semEntregaAutomatica, { events: ['job.inicia', 'job.falha', 'fonte.lote.1', 'fonte.lote.2'] },
      { business: ['particao', 'lote_1', 'lote_2'], screen: ['estado'], truth: ['linhas'] });
    expect(a.classes).toBeLessThan(a.configs);
    expect(a.decoding.some(p => p.differ.includes('linhas') && p.configA.particao === 'failed')).toBe(true);
  });
});

describe('verificação de modelo (entregas fora de ordem, repetidas e perdidas)', () => {
  const run = (canDrop: boolean) => explore(cargaModel, { name: 'carga', description: '', alphabet: ['job.inicia', 'job.falha'], maxExternal: 4 }, {
    maxDepth: 12, maxQueue: 4, maxStates: 50_000, historyEvents: new Set(),
    faults: { name: canDrop ? 'perde' : 'duplica', canDuplicate: () => true, canDrop: () => canDrop }
  });

  it('I1 vale mesmo com lote repetido e fora de ordem (a especificação deduplica)', () => {
    const r = run(false);
    expect(r.truncated).toBe(false);
    expect(r.violations.filter(v => v.invariant === 'I1')).toEqual([]);
  });

  it('ACHADOS #2: lote perdido prende a carga em "carregando" (I2)', () => {
    const v = run(true).violations.find(v => v.invariant === 'I2');
    expect(v?.causes.some(c => c.startsWith('perde'))).toBe(true);
  });
});

describe('conformidade com o código Python real', () => {
  let driver: ProcessDriver;
  beforeAll(() => {
    driver = new ProcessDriver('python3', ['driver_carga.py'], { cwd: DIR, env: { PYTHONPATH: join(DIR, '../../python') } });
  });
  afterAll(async () => { await driver.close(); });

  it('uma tentativa só (sem falha), lotes em qualquer ordem: código = modelo em 200 roteiros', async () => {
    const scripts = randomScripts(cargaModel, ['job.inicia'], { runs: 200, depth: 6, seed: 7 });
    const d = await conform(cargaModel, driver, scripts, abstractCarga, ['estado', 'linhas']);
    expect(d && formatDivergence(d)).toBeNull();
  });

  // ACHADOS #1: defeito deixado de propósito no código. Quando corrigido, este teste passa a falhar: vire `it` normal.
  it.fails('ACHADOS #1: entrega repetida, ou lote atrasado da tentativa anterior, conta duas vezes', async () => {
    const scripts = randomScripts(cargaModel, ['job.inicia', 'job.falha'], { runs: 200, depth: 10, seed: 7, duplicate: 0.3 });
    const d = await conform(cargaModel, driver, scripts, abstractCarga, ['estado', 'linhas']);
    expect(d && formatDivergence(d)).toBeNull();
  });
});
