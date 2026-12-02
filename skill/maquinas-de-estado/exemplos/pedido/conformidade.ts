// node conformidade.ts — verificação de modelo + conformidade do código TS real (driver no mesmo processo)
import { conform, explore, formatDivergence, randomScripts, type Driver } from '../../scripts/lib/index.mjs';
import { model } from './model.ts';
import { Pedido } from './pedido.ts';

const r = explore(model, { name: 'pedido', description: '', alphabet: ['pessoa.paga', 'pessoa.cancela'], maxExternal: 3 }, {
  maxDepth: 8, maxQueue: 3, maxStates: 10_000, historyEvents: new Set(), faults: { name: 'tudo', canDuplicate: () => true, canDrop: () => true }
});
console.log(`verificação de modelo: ${r.states} estados, violações: ${r.violations.map(v => v.invariant).join(', ') || 'nenhuma'}`);

let p = new Pedido();
const acoes: Record<string, () => void> = { 'pessoa.paga': () => p.pagar(), 'pessoa.cancela': () => p.cancelar(), '>gateway.confirma': () => p.confirmacao() };
const driver: Driver = {
  async reset() { p = new Pedido(); },
  async apply(e) { acoes[e](); },
  async observe() { return { status: p.status, cobrado: String(p.cobrado) }; },
  async close() {}
};
const d = await conform(model, driver, randomScripts(model, ['pessoa.paga', 'pessoa.cancela'], { runs: 300, depth: 6, seed: 3, duplicate: 0.3 }), c => model.observe(c), ['status', 'cobrado']);
console.log(d ? formatDivergence(d) : 'conformidade: código = modelo em 300 roteiros');
if (d || r.violations.length) process.exitCode = 1;
