/** Exemplo TypeScript: o código roda no mesmo processo do teste (driver em processo, sem JSON). */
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
import { Pedido, TELA } from './pedido';

const DIR = join(__dirname);

// --- Modelo (máquina 01) -------------------------------------------------------------------------------------
const { list, t } = transitions();
t(['01#1'], 'pedido', 'aberto', 'pagando', 'pessoa.paga', undefined, A('gateway.confirma'));
t(['01#2'], 'pedido', ['aberto', 'pagando'], 'cancelado', 'pessoa.cancela');
t(['01#3'], 'pedido', 'pagando', 'pago', 'gateway.confirma');
t(['01#3'], 'cobranca', 'NAO', 'SIM', 'gateway.confirma', is('pedido', 'pagando'));
t(['01#4'], 'pedido', 'cancelado', 'estornado', 'gateway.confirma');

const pedidoModel: Model<{ status: string; cobrado: string }> = {
  regions: [region('pedido', '01', ['aberto', 'pagando', 'pago', 'cancelado', 'estornado'], 'aberto'), region('cobranca', '01', ['NAO', 'SIM'], 'NAO')],
  transitions: list,
  externalEvents: ['pessoa.paga', 'pessoa.cancela'],
  initial: () => ({ pedido: 'aberto', cobranca: 'NAO' }),
  // tela = o texto que a pessoa vê (coluna "O que a pessoa vê" da máquina), não o nome do estado
  observe: c => ({ status: TELA[c.pedido as keyof typeof TELA], cobrado: String(c.cobranca === 'SIM') }),
  invariants: [{ id: 'I1', description: 'cancelado não fica cobrado', checkAt: 'sempre', fidelity: 'exata', holds: c => !['cancelado', 'estornado'].includes(c.pedido) || c.cobranca === 'NAO' }]
};

/** Driver em processo: cada evento do modelo vira uma chamada ao código real. */
function pedidoDriver(): Driver {
  let p = new Pedido();
  const acoes: Record<string, () => void> = { 'pessoa.paga': () => p.pagar(), 'pessoa.cancela': () => p.cancelar(), '>gateway.confirma': () => p.confirmacao() };
  return {
    async reset() { p = new Pedido(); },
    async apply(e) { acoes[e](); },
    async observe() { return { status: TELA[p.status], cobrado: String(p.cobrado) }; },
    async close() {}
  };
}

describe('exemplo TypeScript: pedido com confirmação assíncrona', () => {
  it('documentação: estados do tipo TS na máquina e fluxo apontando para transições que existem', () => {
    const { machines, machineDocs, refs, pathRefs } = loadMachinesAndFlows(join(DIR, 'docs/estados'), join(DIR, 'docs/fluxos'), /^\d\d-.*\.md$/);
    expect(missingStates(machineDocs[0].text, f => readFileSync(join(DIR, f), 'utf8')).missing).toEqual([]);
    expect(trace(machines, refs, pathRefs)).toEqual({ dangling: [], uncovered: [] });
    expect(missingModelIds(pedidoModel, machineDocs)).toEqual([]);
  });

  it('redução: nenhum estado que a pessoa não distingue; a tela nunca mente sobre a cobrança', () => {
    const { a } = reduceSlice(pedidoModel, { events: ['pessoa.paga', 'pessoa.cancela'] }, { business: ['pedido', 'cobranca'], screen: ['status'], truth: ['cobrado'] });
    expect(a.merges).toEqual([]);
    expect(a.decoding).toEqual([]);
  });

  it('redução com as entregas como eventos externos: enxerga "processando pagamento" e o estorno', () => {
    const { a } = reduceSlice(withExternalDeliveries(pedidoModel), { events: ['pessoa.paga', 'pessoa.cancela', 'gateway.confirma'] },
      { business: ['pedido', 'cobranca'], screen: ['status'], truth: ['cobrado'] });
    expect(a.configs).toBe(5);
    expect(a.merges).toEqual([]);
    expect(a.decoding).toEqual([]);
  });

  it('verificação de modelo: I1 vale com confirmação atrasada, repetida ou perdida', () => {
    const r = explore(pedidoModel, { name: 'pedido', description: '', alphabet: ['pessoa.paga', 'pessoa.cancela'], maxExternal: 3 }, {
      maxDepth: 8, maxQueue: 3, maxStates: 10_000, historyEvents: new Set(), faults: { name: 'tudo', canDuplicate: () => true, canDrop: () => true }
    });
    expect(r.violations).toEqual([]);
  });

  it('conformidade: código = modelo em 300 roteiros com confirmação fora de ordem, repetida e sem pedido', async () => {
    const scripts = randomScripts(pedidoModel, ['pessoa.paga', 'pessoa.cancela'], {
      runs: 300, depth: 6, seed: 3, duplicate: 0.3, unsolicited: { events: ['gateway.confirma'], probability: 0.2 }
    });
    const d = await conform(pedidoModel, pedidoDriver(), scripts, c => pedidoModel.observe(c), ['status', 'cobrado']);
    expect(d && formatDivergence(d)).toBeNull();
  });
});
