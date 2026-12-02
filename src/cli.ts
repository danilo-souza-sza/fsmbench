#!/usr/bin/env -S npx tsx
/**
 * maquinas check            completude (estados do código nas máquinas), fluxos × máquinas e citações arquivo#símbolo
 * maquinas impact [base]    o que a mudança toca (padrão: origin/main ou HEAD~1) e o que ela deixou velho
 * maquinas reduce [dom...]  redução por bissimulação dos domínios declarados em `reduceModule`
 * maquinas init             copia os modelos de documentação para as pastas da configuração
 * Sai com código 1 quando `check` encontra problema (para o `npm test` e o hook de commit).
 */
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig } from './config';
import { missingStates } from './checks/states';
import { checkRefs, markdownFiles, readText, repoFiles } from './checks/symbols';
import { loadMachinesAndFlows, trace } from './checks/trace';
import { changedFiles, impact } from './checks/impact';
import { formatAnalysis, reduceSlice, type ReduceOptions, type ReduceSlice } from './formal/reduce';
import type { Model } from './formal/types';

/** Contrato do módulo de redução do projeto (`reduceModule`). */
export interface ReduceDomain<O extends object = Record<string, unknown>> {
  model: Model<O>;
  slices: Record<string, ReduceSlice>;
  options: ReduceOptions<O>;
  maxStates?: number;
}

const cfg = loadConfig();
const [cmd = 'check', ...args] = process.argv.slice(2);

function check(): boolean {
  let ok = true;
  const { machines, machineDocs, flows, refs, pathRefs } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  console.log(`[estados] ${machineDocs.length} máquinas`);
  for (const { name, text } of machineDocs) {
    const r = missingStates(text, readText);
    if (r.missing.length || r.unresolved.length) ok = false;
    for (const m of r.missing) console.log(`  ✗ ${name}: falta na tabela de Estados: ${m}`);
    for (const u of r.unresolved) console.log(`  ✗ ${name}: tipo não encontrado no código: ${u}`);
  }
  const { dangling, uncovered } = trace(machines, refs, pathRefs);
  console.log(`[fluxos×máquinas] ${flows.length} fluxos; referências quebradas: ${dangling.length}; transições sem jornada: ${uncovered.length}`);
  for (const d of dangling) console.log(`  ✗ ${d}`);
  for (const u of uncovered) console.log(`  ✗ ${u} (sem linha **Caminho** nem marcada interna)`);
  if (dangling.length || uncovered.length) ok = false;
  const docs = markdownFiles(cfg.docs, cfg.skipDocs).map(name => ({ name, text: readFileSync(name, 'utf8') }));
  const { total, problems } = checkRefs(docs, { files: repoFiles(), readFile: readText });
  console.log(`[citações] ${total} citações arquivo#símbolo; quebradas: ${problems.length}`);
  for (const p of problems) console.log(`  ✗ ${p.doc}:${p.line} ${p.ref} → ${p.problem}`);
  if (problems.length) ok = false;
  return ok;
}

function showImpact(base: string) {
  const { machineDocs, flows } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  const docs = markdownFiles(cfg.docs, cfg.skipDocs).map(name => ({ name, text: readFileSync(name, 'utf8') }));
  const r = impact(changedFiles(base), machineDocs, flows, docs, repoFiles());
  for (const [file, ids] of r.transitions) {
    console.log(`${file}\n  máquinas: ${ids.join(', ')}`);
    const fl = [...new Set(ids.flatMap(id => r.flowsByTransition.get(id) || []))];
    if (fl.length) console.log(`  fluxos: ${fl.slice(0, 12).join(', ')}${fl.length > 12 ? ` (+${fl.length - 12})` : ''}`);
  }
  if (r.staleRefs.length || r.staleTests.length) {
    console.log('⚠ Citações que esta mudança deixou velhas:');
    for (const p of r.staleRefs) console.log(`  ${p.doc}:${p.line} ${p.ref} → ${p.problem}`);
    for (const t of r.staleTests) console.log(`  ${t}`);
  }
  console.log('Mudou a mecânica? Atualize a máquina. Mudou o que a pessoa vê ou a regra? Reescreva o fluxo. Criou ou alterou máquina? `maquinas reduce` antes de codar.');
}

async function reduce(names: string[]) {
  if (!cfg.reduceModule) { console.log('Defina `reduceModule` em maquinas.config.json (módulo que exporta `domains`).'); process.exitCode = 1; return; }
  const mod = await import(pathToFileURL(resolve(cfg.reduceModule)).href);
  const domains: Record<string, ReduceDomain<any>> = mod.domains;
  for (const name of names.length ? names : Object.keys(domains)) {
    const d = domains[name];
    if (!d) { console.log(`domínio desconhecido: ${name}`); process.exitCode = 1; continue; }
    for (const [slice, s] of Object.entries(d.slices)) {
      const t0 = Date.now();
      const { a } = reduceSlice(d.model, s, d.options, d.maxStates);
      console.log(formatAnalysis(`${name} / ${slice}`, a, Date.now() - t0).join('\n'));
    }
  }
}

function init() {
  const tpl = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'docs');
  for (const [from, to] of [['estados', cfg.machines], ['fluxos', cfg.flows]] as const) {
    if (existsSync(to)) { console.log(`já existe, não sobrescrevo: ${to}`); continue; }
    mkdirSync(dirname(to), { recursive: true });
    cpSync(join(tpl, from), to, { recursive: true });
    console.log(`criado: ${to}`);
  }
}

if (cmd === 'check') { if (!check()) process.exitCode = 1; }
else if (cmd === 'impact') showImpact(args[0] || 'HEAD~1');
else if (cmd === 'reduce') await reduce(args);
else if (cmd === 'init') init();
else { console.log('uso: maquinas check | impact [base] | reduce [domínio...] | init'); process.exitCode = 1; }
