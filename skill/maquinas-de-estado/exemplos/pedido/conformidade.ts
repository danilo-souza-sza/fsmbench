// node conformidade.ts — IDs do modelo na máquina + verificação de modelo + conformidade do código TS real (driver no mesmo processo)
import { readFileSync } from 'node:fs';
import { conform, explore, formatDivergence, missingModelIds, randomScripts, unmodeledMachineIds, type Driver } from '../../scripts/lib/index.mjs';
import { model } from './model.ts';
import { Pedido, TELA } from './pedido.ts';

const maquina = [{ nn: '01', text: readFileSync(new URL('./docs/estados/01-pedido.md', import.meta.url), 'utf8') }];
const ids = [...missingModelIds(model, maquina), ...unmodeledMachineIds(model, maquina)];
console.log(`IDs do modelo ausentes na máquina: ${missingModelIds(model, maquina).join(', ') || 'nenhum'}; transições da máquina sem modelo: ${unmodeledMachineIds(model, maquina).join(', ') || 'nenhuma'}`);

const r = explore(model, { name: 'pedido', description: '', alphabet: ['pessoa.paga', 'pessoa.cancela'], maxExternal: 3 }, {
  maxDepth: 8, maxQueue: 3, maxStates: 10_000, historyEvents: new Set(), faults: { name: 'tudo', canDuplicate: () => true, canDrop: () => true }
});
console.log(`verificação de modelo: ${r.states} estados, violações: ${r.violations.map(v => v.invariant).join(', ') || 'nenhuma'}`);

let p = new Pedido();
const acoes: Record<string, () => void> = { 'pessoa.paga': () => p.pagar(), 'pessoa.cancela': () => p.cancelar(), '>gateway.confirma': () => p.confirmacao() };
const driver: Driver = {
  async reset() { p = new Pedido(); },
  async apply(e) { acoes[e](); },
  async observe() { return { status: TELA[p.status], cobrado: String(p.cobrado) }; },
  async close() {}
};
// ordem, repetição e confirmação que ninguém pediu (webhook forjado / painel do gateway)
const roteiros = randomScripts(model, ['pessoa.paga', 'pessoa.cancela'], {
  runs: 300, depth: 6, seed: 3, duplicate: 0.3, unsolicited: { events: ['gateway.confirma'], probability: 0.2 }
});
const d = await conform(model, driver, roteiros, c => model.observe(c), ['status', 'cobrado']);
console.log(d ? formatDivergence(d) : 'conformidade: código = modelo em 300 roteiros');
if (ids.length || d || r.violations.length) process.exitCode = 1;
