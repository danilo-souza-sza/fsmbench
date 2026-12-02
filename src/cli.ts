#!/usr/bin/env node
/**
 * maquinas check            completude (estados do código nas máquinas), fluxos × máquinas e citações arquivo#símbolo
 * maquinas impact [base]    o que a mudança toca (padrão: origin/main ou HEAD~1) e o que ela deixou velho
 * maquinas reduce [dom...]  redução por bissimulação dos domínios declarados em `reduceModule`
 * maquinas init             copia os modelos de documentação para as pastas da configuração
 * maquinas scaffold arquivo#Tipo [nome]   esqueleto de máquina com os estados do tipo (TS) ou do Enum/Literal (Python)
 * maquinas install-skill [--projeto]      instala a skill em ~/.claude/skills (e em .agents/skills do projeto)
 * maquinas version
 * Sai com código 1 quando `check` encontra problema (para o `npm test` e o hook de commit).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig } from './config';
import { declaredStates, missingStates } from './checks/states';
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

declare const __MAQUINAS_VERSION__: string | undefined;
const VERSION = typeof __MAQUINAS_VERSION__ !== 'undefined' ? __MAQUINAS_VERSION__ : 'dev';
/** Raiz deste kit: no código-fonte, a pasta do repositório; na skill, a pasta da skill (scripts/..). */
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

const cfg = loadConfig();
const [cmd = 'ajuda', ...args] = process.argv.slice(2);

function check(): boolean {
  let ok = true;
  const { machines, machineDocs, flows, refs, pathRefs } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  console.log(`[estados] ${machineDocs.length} máquinas`);
  for (const { name, text } of machineDocs) {
    const r = missingStates(text, readText);
    if (r.missing.length || r.unresolved.length) ok = false;
    for (const m of r.missing) console.log(`  ✗ ${name}: falta na tabela de Estados: ${m}`);
    for (const u of r.unresolved) console.log(`  ✗ ${name}: tipo não encontrado no código: ${u}`);
    if (r.extra.length) console.log(`  ⚠ ${name}: estados na máquina que nenhum tipo listado declara (derivados ou ainda não codificados?): ${r.extra.join(', ')}`);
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
    process.exitCode = 1;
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
  const tpl = join(ROOT, 'templates', 'docs');
  for (const [from, to] of [['estados', cfg.machines], ['fluxos', cfg.flows]] as const) {
    // completa o que faltar sem sobrescrever nada que já existe
    const had = existsSync(to);
    mkdirSync(to, { recursive: true });
    cpSync(join(tpl, from), to, { recursive: true, force: false, errorOnExist: false });
    console.log(had ? `completado (sem sobrescrever): ${to}` : `criado: ${to}`);
  }
}

function scaffold(ref: string | undefined, nome: string | undefined) {
  const [file, type] = (ref || '').split('#');
  if (!file || !type) { console.log('uso: maquinas scaffold caminho/arquivo.(ts|py)#Tipo [nome-do-elemento]'); process.exitCode = 1; return; }
  const src = readText(file);
  const values = src == null ? null : declaredStates(src, file, type);
  if (!values) { console.log(`tipo não encontrado: ${ref}`); process.exitCode = 1; return; }
  mkdirSync(cfg.machines, { recursive: true });
  const used = readdirSync(cfg.machines).map(f => /^(\d\d)-/.exec(f)?.[1]).filter(Boolean).map(Number);
  const nn = String((used.length ? Math.max(...used) : 0) + 1).padStart(2, '0');
  const slug = (nome || type).replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const path = join(cfg.machines, `${nn}-${slug}.md`);
  const rows = values.map(v => `| \`${v}\` | Fixo? Transitório? | (condição nas variáveis) | (prazo ou evento de fim, se transitório) | (o que a pessoa vê) |`).join('\n');
  writeFileSync(path, `# ${nn} — ${nome || type}
<!-- estados-do-codigo: ${ref} -->

**Onde vive:** (tabela, documento, memória, fila) · **Dono da verdade:** (quem decide em caso de divergência)
**Interage com:** (outros elementos; marque os canais assíncronos)

## Estados

| Estado | Fixo/Transitório | Definição | Prazo ou evento de fim | Saída |
|---|---|---|---|---|
${rows}

## Transições

| # | De → Para | Gatilho | Canal | Condição | Efeito | Fonte | Teste |
|---|---|---|---|---|---|---|---|

## Checagens de completude

- Estados sem saída · transitórios sem prazo · transições sem teste · combinações impossíveis que o código aceita

## Defeitos encontrados

| Tipo | Descrição | Fonte | Achado |
|---|---|---|---|
`);
  console.log(`criado: ${path} (${values.length} estados de ${ref}). Agora: transições, canais, saídas — ver references/1-maquinas.md da skill.`);
}

function installSkill(projeto: boolean) {
  const skill = existsSync(join(ROOT, 'SKILL.md')) ? ROOT : join(ROOT, 'skill', 'maquinas-de-estado');
  if (!existsSync(join(skill, 'SKILL.md'))) { console.log('skill não encontrada: rode `npm run build:skill` no kit'); process.exitCode = 1; return; }
  const targets = [join(homedir(), '.claude', 'skills', 'maquinas-de-estado'), ...(projeto ? [join('.agents', 'skills', 'maquinas-de-estado')] : [])];
  for (const t of targets) {
    mkdirSync(dirname(t), { recursive: true });
    cpSync(skill, t, { recursive: true, filter: s => !s.includes('__pycache__') });
    console.log(`skill instalada: ${t}`);
  }
  console.log('Copie também o bloco de regras (templates/REGRAS-AGENTE.md) para AGENTS.md, CLAUDE.md ou GEMINI.md do projeto.');
}

if (cmd === 'check') { if (!check()) process.exitCode = 1; }
else if (cmd === 'impact') showImpact(args[0] || 'HEAD~1');
else if (cmd === 'reduce') await reduce(args);
else if (cmd === 'init') init();
else if (cmd === 'scaffold') scaffold(args[0], args[1]);
else if (cmd === 'install-skill') installSkill(args.includes('--projeto'));
else if (cmd === 'version' || cmd === '--version') console.log(VERSION);
else {
  if (cmd !== 'ajuda' && cmd !== '--help') console.log(`comando desconhecido: ${cmd}`); console.log('uso: maquinas check | impact [base] | reduce [domínio...] | init | scaffold arquivo#Tipo [nome] | install-skill [--projeto] | version'); if (cmd !== 'ajuda' && cmd !== '--help') process.exitCode = 1; }
