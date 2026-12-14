#!/usr/bin/env node
/**
 * fsmbench check            completeness (code states in the machines), flows × machines, file#symbol citations and,
 *                           once the project has a root index.md with okf_version, the OKF frontmatter and indexes
 * fsmbench index            regenerates the index.md of every docs folder (OKF v0.3 listing; opts the project in)
 * fsmbench impact [base]    what the change touches (default: HEAD~1) and what it left stale
 * fsmbench row NN#id [...]  prints only those machine rows (read 1 row, not the whole machine)
 * fsmbench node ID [...]    prints only those flow nodes (heading `#### LOAD.DAILY — …`) and lists their sub-nodes
 * fsmbench neighbors NN#id|file#symbol [...] [--depth N]   what the docs link to a transition (or to the transitions
 *                           citing a symbol): transitions it cites, that cite it or share a symbol, flows, mentions
 * fsmbench diagram NN|NN#id   Mermaid drawing from the Transitions tables: NN = the whole machine as a state diagram;
 *                           NN#id = that transition with the transitions linked to it in any machine (`neighbors`)
 * fsmbench reduce [dom...]  bisimulation reduction of the domains declared in `reduceModule`
 * fsmbench init [--data]    copies the documentation templates into the configured folders (never overwrites) and,
 *                           in a new project, writes the index.md files;
 *                           --data adds the data-pipeline / ML machine templates
 * fsmbench scaffold file#Type [name]   machine skeleton with the states of the type (TS) or Enum/Literal (Python)
 * fsmbench scaffold-formal docs/states/NN-name.md [--py]   formal model + conformance (+ Python driver) skeleton
 *                           from the machine table, in formal/<name>/ (never overwrites)
 * fsmbench install-skill [--project] [--for …]   installs the skill in ~/.claude/skills (and in the project's .agents/skills)
 * fsmbench version
 * `check` and `impact` exit with code 1 when they find a problem (for `npm test` and the commit hook).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig } from './config';
import { declaredStates, missingStates } from './checks/states';
import { checkRefs, markdownFiles, readText, repoFiles } from './checks/symbols';
import { loadMachinesAndFlows, trace } from './checks/trace';
import { changedFiles, compactRow, impact, nodeOf, rowsOf } from './checks/impact';
import { neighbors } from './checks/neighbors';
import { neighborDiagram, stateDiagram } from './checks/diagram';
import { formatAnalysis, reduceSlice, type ReduceOptions, type ReduceSlice } from './formal/reduce';
import type { Model } from './formal/types';
import { generate } from './scaffoldFormal';
import { checkOkf, okfOptedIn, writeIndexes } from './okf';

/** Contract of the project's reduction module (`reduceModule`). */
export interface ReduceDomain<O extends object = Record<string, unknown>> {
  model: Model<O>;
  slices: Record<string, ReduceSlice>;
  options: ReduceOptions<O>;
  maxStates?: number;
}

declare const __MACHINES_VERSION__: string | undefined;
const VERSION = typeof __MACHINES_VERSION__ !== 'undefined' ? __MACHINES_VERSION__ : 'dev';
/** Root of this kit: in the source, the repository folder; in the skill, the skill folder (scripts/..). */
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

const cfg = loadConfig();
const [cmd = 'help', ...args] = process.argv.slice(2);

function check(): boolean {
  let ok = true;
  const { machines, machineDocs, flows, refs, pathRefs } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  console.log(`[states] ${machineDocs.length} machines`);
  for (const { name, text } of machineDocs) {
    const r = missingStates(text, readText);
    if (r.missing.length || r.unresolved.length) ok = false;
    for (const m of r.missing) console.log(`  ✗ ${name}: missing from the States table: ${m}`);
    for (const u of r.unresolved) console.log(`  ✗ ${name}: type not found in code: ${u}`);
    if (r.extra.length) console.log(`  ⚠ ${name}: states in the machine that no listed type declares (derived or not coded yet?): ${r.extra.join(', ')}`);
  }
  const { dangling, uncovered } = trace(machines, refs, pathRefs);
  console.log(`[flows×machines] ${flows.length} flows; broken references: ${dangling.length}; transitions without a journey: ${uncovered.length}`);
  for (const d of dangling) console.log(`  ✗ ${d}`);
  for (const u of uncovered) console.log(`  ✗ ${u} (no **Path** line and not marked internal)`);
  if (dangling.length || uncovered.length) ok = false;
  const docs = markdownFiles(cfg.docs, cfg.skipDocs).map(name => ({ name, text: readFileSync(name, 'utf8') }));
  const { total, problems } = checkRefs(docs, { files: repoFiles(), readFile: readText });
  console.log(`[citations] ${total} file#symbol citations; broken: ${problems.length}`);
  for (const p of problems) console.log(`  ✗ ${p.doc}:${p.line} ${p.ref} → ${p.problem}`);
  if (problems.length) ok = false;
  // OKF is opt-in (root index.md with okf_version): projects that keep their metadata in comments see nothing here
  const okf = checkOkf(cfg.docs, [...machineDocs, ...flows]);
  if (okf) {
    console.log(`[okf] ${machineDocs.length + flows.length} machines and flows; problems: ${okf.length}`);
    for (const p of okf) console.log(`  ✗ ${p}`);
    if (okf.length) ok = false;
  }
  return ok;
}

function index() {
  const { written, collisions } = writeIndexes(cfg.docs);
  for (const c of collisions) console.log(`⚠ ${c}: index.md is a reserved name — rename this file (e.g. GUIDE.md); no index written in its folder`);
  for (const w of written) console.log(`written: ${w}`);
  if (!written.length) console.log(`index: up to date (${cfg.docs})`);
}

function machineRows(machineDocs: { name: string; text: string }[], ref: string): string[] {
  const [nn, id] = ref.split('#');
  const doc = machineDocs.find(d => new RegExp(`(^|/)${nn}-[^/]*\\.md$`).test(d.name));
  return doc && id ? rowsOf(doc.text, id) : [];
}

function showRows(refs: string[]) {
  const { machineDocs } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  for (const ref of refs) {
    const rows = machineRows(machineDocs, ref);
    console.log(`\n${ref}`);
    if (!rows.length) { console.log('  not found'); process.exitCode = 1; }
    for (const row of rows) console.log(row);
  }
}

function showNodes(ids: string[]) {
  const { flows } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  for (const id of ids) {
    const hit = flows.map(f => ({ name: f.name, node: nodeOf(f.text, id) })).find(h => h.node);
    if (!hit?.node) { console.log(`\n${id}\n  not found`); process.exitCode = 1; continue; }
    console.log(`\n(${hit.name})\n${hit.node.text}`);
    if (hit.node.children.length) console.log(`\nSub-nodes: ${hit.node.children.join(', ')}`);
  }
}

function showNeighbors(refs: string[], depth: number) {
  const { machineDocs, flows } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  const docs = markdownFiles(cfg.docs, cfg.skipDocs).map(name => ({ name, text: readFileSync(name, 'utf8') }));
  const summary = (ref: string) => compactRow(machineRows(machineDocs, ref)[0] || '');
  for (const ref of refs) {
    const r = neighbors(ref, machineDocs, flows, docs, { depth });
    console.log(`\n${ref}  ${summary(ref)}`);
    if (!r.found) { console.log('  not found'); process.exitCode = 1; continue; }
    for (const n of r.transitions) console.log(`  ${'·'.repeat(n.hop)} ${n.ref}  ${summary(n.ref)}  ← ${n.via}`);
    for (const [t, nodes] of r.flows) console.log(`  flows ${t}: ${nodes.join(', ')}`);
    if (r.mentions.length) console.log(`  also mentioned in: ${r.mentions.join(', ')}`);
    if (r.sameCode.length) console.log(`  same code cited in: ${r.sameCode.join(', ')}`);
    if (r.hubs.length) console.log(`  not walked (cited by too many transitions): ${r.hubs.join(', ')}`);
  }
  console.log('\nRead the rows that matter: `fsmbench row NN#id`. Walk further: `--depth 2`.');
}

function showDiagram(ref: string | undefined) {
  const { machineDocs, flows } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  const [nn, id] = (ref || '').split('#');
  const doc = machineDocs.find(d => new RegExp(`(^|/)${nn}-[^/]*\\.md$`).test(d.name));
  const docs = id ? markdownFiles(cfg.docs, cfg.skipDocs).map(name => ({ name, text: readFileSync(name, 'utf8') })) : [];
  const drawing = !nn || !doc ? null : id ? neighborDiagram(ref!, machineDocs, flows, docs) : stateDiagram(doc);
  if (!drawing) { console.log('usage: fsmbench diagram NN | NN#id   (NN = the two digits of docs/states/NN-name.md; NN#id = one of its transitions)'); process.exitCode = 1; return; }
  // fenced, so the output can be pasted into any Markdown file (GitHub renders it)
  console.log('```mermaid\n' + drawing + '\n```');
}

function showImpact(base: string) {
  const { machineDocs, flows } = loadMachinesAndFlows(cfg.machines, cfg.flows, new RegExp(cfg.flowFilePattern));
  const docs = markdownFiles(cfg.docs, cfg.skipDocs).map(name => ({ name, text: readFileSync(name, 'utf8') }));
  const r = impact(changedFiles(base), machineDocs, flows, docs, repoFiles());
  for (const [file, ids] of r.transitions) {
    console.log(`${file}\n  machines: ${ids.length} transitions`);
    for (const id of ids.slice(0, 25)) console.log(`    ${id}  ${compactRow(machineRows(machineDocs, id)[0] || '')}`);
    if (ids.length > 25) console.log(`    (+${ids.length - 25}: ${ids.slice(25).join(', ')})`);
    const fl = [...new Set(ids.flatMap(id => r.flowsByTransition.get(id) || []))];
    if (fl.length) console.log(`  flows: ${fl.slice(0, 12).join(', ')}${fl.length > 12 ? ` (+${fl.length - 12})` : ''}`);
  }
  if (r.staleRefs.length || r.staleTests.length) {
    console.log('⚠ Citations this change left stale:');
    for (const p of r.staleRefs) console.log(`  ${p.doc}:${p.line} ${p.ref} → ${p.problem}`);
    for (const t of r.staleTests) console.log(`  ${t}`);
    process.exitCode = 1;
  }
  if (r.transitions.size) console.log('Read only what matters, not the whole file: `fsmbench row 01#3 02#1` (machine rows) or `fsmbench node LOAD.DAILY` (flow node).');
  console.log('Changed the mechanics? Update the machine. Changed what the person sees or the rule? Rewrite the flow. Created or changed a machine? `fsmbench reduce` before coding.');
}

async function reduce(names: string[]) {
  if (!cfg.reduceModule) { console.log('Set `reduceModule` in machines.config.json (a module exporting `domains`).'); process.exitCode = 1; return; }
  const mod = await import(pathToFileURL(resolve(cfg.reduceModule)).href);
  const domains: Record<string, ReduceDomain<any>> = mod.domains;
  for (const name of names.length ? names : Object.keys(domains)) {
    const d = domains[name];
    if (!d) { console.log(`unknown domain: ${name}`); process.exitCode = 1; continue; }
    for (const [slice, s] of Object.entries(d.slices)) {
      const t0 = Date.now();
      const { a } = reduceSlice(d.model, s, d.options, d.maxStates);
      console.log(formatAnalysis(`${name} / ${slice}`, a, Date.now() - t0).join('\n'));
    }
  }
}

function init(data: boolean) {
  const tpl = join(ROOT, 'templates', 'docs');
  const fresh = !existsSync(cfg.machines) && !existsSync(cfg.flows);
  // the flows guide used to be INDEX.md (exact name: on a case-insensitive disk existsSync would also match index.md)
  const legacyGuide = existsSync(cfg.flows) && readdirSync(cfg.flows).includes('INDEX.md');
  for (const [from, to] of [['states', cfg.machines], ['flows', cfg.flows]] as const) {
    // fills in what's missing without overwriting anything that already exists
    const had = existsSync(to);
    mkdirSync(to, { recursive: true });
    cpSync(join(tpl, from), to, { recursive: true, force: false, errorOnExist: false, filter: s => !(legacyGuide && basename(s) === 'GUIDE.md') });
    console.log(had ? `completed (nothing overwritten): ${to}` : `created: ${to}`);
  }
  if (data) {
    // data profile: machine templates for partitions, runs, backfills, sources, dashboards and model versions
    const to = join(cfg.machines, 'data-templates');
    mkdirSync(to, { recursive: true });
    cpSync(join(ROOT, 'templates', 'data'), to, { recursive: true, force: false, errorOnExist: false });
    console.log(`data templates: ${to} (copy each one you need to ${cfg.machines}/NN-name.md)`);
  }
  if (legacyGuide) console.log(`${join(cfg.flows, 'INDEX.md')} is the flows guide under its old name: rename it to GUIDE.md (index.md is now the generated listing)`);
  // a project that keeps its metadata in comments is not opted in to OKF behind its back
  if (fresh || okfOptedIn(cfg.docs)) index();
  else console.log("existing docs left as they are; to adopt OKF (frontmatter + generated index.md) see the skill's references/okf.md");
}

function scaffold(ref: string | undefined, name: string | undefined) {
  const [file, type] = (ref || '').split('#');
  if (!file || !type) { console.log('usage: fsmbench scaffold path/file.(ts|py)#Type [element-name]'); process.exitCode = 1; return; }
  const src = readText(file);
  const values = src == null ? null : declaredStates(src, file, type);
  if (!values) { console.log(`type not found: ${ref}`); process.exitCode = 1; return; }
  mkdirSync(cfg.machines, { recursive: true });
  const used = readdirSync(cfg.machines).map(f => /^(\d\d)-/.exec(f)?.[1]).filter(Boolean).map(Number);
  const nn = String((used.length ? Math.max(...used) : 0) + 1).padStart(2, '0');
  const slug = (name || type).replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const path = join(cfg.machines, `${nn}-${slug}.md`);
  const rows = values.map(v => `| \`${v}\` | Fixed? Transient? | (condition on the variables) | (deadline or end event, if transient) | (what the person sees) |`).join('\n');
  writeFileSync(path, `---
type: State Machine
title: ${JSON.stringify(name || type)}
description: (one sentence — what this element is and where its state lives)
x-fsmbench-code-states: [${ref}]
---

# ${nn} — ${name || type}

**Lives in:** (table, document, memory, queue) · **Source of truth:** (who decides when they disagree)
**Interacts with:** (other elements; mark the asynchronous channels)

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
${rows}

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|

## Completeness checks

- States with no exit · transient states with no deadline · transitions with no test · impossible combinations the code accepts

## Defects found

| Kind | Description | Source | Finding |
|---|---|---|---|
`);
  console.log(`created: ${path} (${values.length} states from ${ref}). Next: transitions, channels, outputs — see the skill's references/1-machines.md.`);
  if (okfOptedIn(cfg.docs)) index();
}

function scaffoldFormal(machineDoc: string | undefined, py: boolean) {
  const m = machineDoc && /^(\d\d)-(.+)\.md$/.exec(basename(machineDoc));
  if (!m || !existsSync(machineDoc!)) { console.log('usage: fsmbench scaffold-formal docs/states/NN-name.md [--py]'); process.exitCode = 1; return; }
  const [, nn, slug] = m;
  const out = join('formal', slug);
  mkdirSync(out, { recursive: true });
  const skill = existsSync(join(ROOT, 'SKILL.md')) ? ROOT : join(ROOT, 'skill', 'state-machines');
  const files = generate(readFileSync(machineDoc!, 'utf8'), nn, slug, { py });
  for (const [name, text] of Object.entries(files)) {
    const path = join(out, name);
    if (existsSync(path)) { console.log(`kept (exists): ${path}`); continue; }
    writeFileSync(path, text.replaceAll('<SKILL>', relative(resolve(out), skill) || '.').replaceAll('<MACHINE>', relative(resolve(out), resolve(machineDoc!))));
    console.log(`created: ${path}`);
  }
  console.log('Next: guards, A emissions, ghost regions and invariants (TODOs in model.ts); then the driver. See references/3-formal-model.md.');
}

/** Agent → the project file that agent reads its rules from. */
const RULES_FILES: Record<string, string> = { claude: 'CLAUDE.md', agents: 'AGENTS.md', gemini: 'GEMINI.md' };

async function installSkill(project: boolean, forAgents: string | undefined) {
  const skill = existsSync(join(ROOT, 'SKILL.md')) ? ROOT : join(ROOT, 'skill', 'state-machines');
  if (!existsSync(join(skill, 'SKILL.md'))) { console.log('skill not found: run `npm run build:skill` in the kit'); process.exitCode = 1; return; }
  const targets = [join(homedir(), '.claude', 'skills', 'state-machines'), ...(project ? [join('.agents', 'skills', 'state-machines')] : [])];
  for (const t of targets) {
    mkdirSync(dirname(t), { recursive: true });
    cpSync(skill, t, { recursive: true, filter: s => !s.includes('__pycache__') });
    console.log(`skill installed: ${t}`);
  }
  const rules = readFileSync(join(skill, 'templates', 'AGENT-RULES.md'), 'utf8');
  const marker = rules.split('\n')[0];
  let chosen = forAgents;
  if (chosen === undefined && process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    chosen = await rl.question(`\nAdd the agent rules to this project (${process.cwd()})?\n  ${Object.entries(RULES_FILES).map(([k, f]) => `${k} → ${f}`).join('   ')}\nWhich (comma-separated, Enter for none): `);
    rl.close();
  }
  for (const key of (chosen ?? '').split(',').map(k => k.trim().toLowerCase()).filter(k => k && k !== 'none')) {
    const file = RULES_FILES[key];
    if (!file) { console.log(`unknown agent: ${key} (use ${Object.keys(RULES_FILES).join(', ')} or none)`); process.exitCode = 1; continue; }
    const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
    if (current.includes(marker)) { console.log(`rules already in ${file}`); continue; }
    writeFileSync(file, current + (current && !current.endsWith('\n') ? '\n' : '') + (current ? '\n' : '') + rules);
    console.log(`rules added: ${file}`);
  }
  if (!chosen) console.log(`rules not added: run again with --for ${Object.keys(RULES_FILES).join(', ')}`);
  console.log(`
Next: open your agent in the project (new session) and paste:
  Adopt the state-machines method in this project.`);
}

if (cmd === 'check') { if (!check()) process.exitCode = 1; }
else if (cmd === 'index') index();
else if (cmd === 'impact') showImpact(args[0] || 'HEAD~1');
else if (cmd === 'row') showRows(args);
else if (cmd === 'node') showNodes(args);
else if (cmd === 'neighbors') {
  const d = args.indexOf('--depth');
  showNeighbors(d < 0 ? args : args.filter((_, i) => i !== d && i !== d + 1), d < 0 ? 1 : Number(args[d + 1]) || 1);
}
else if (cmd === 'diagram') showDiagram(args[0]);
else if (cmd === 'reduce') await reduce(args);
else if (cmd === 'init') init(args.includes('--data'));
else if (cmd === 'scaffold') scaffold(args[0], args[1]);
else if (cmd === 'scaffold-formal') scaffoldFormal(args.find(a => !a.startsWith('--')), args.includes('--py'));
else if (cmd === 'install-skill') await installSkill(args.includes('--project'), args.includes('--for') ? args[args.indexOf('--for') + 1] ?? '' : undefined);
else if (cmd === 'version' || cmd === '--version') console.log(VERSION);
else {
  const asked = cmd === 'help' || cmd === '--help';
  if (!asked) console.log(`unknown command: ${cmd}`);
  console.log('usage: fsmbench check | index | impact [base] | row NN#id... | node ID... | neighbors NN#id|file#symbol... [--depth N] | diagram NN|NN#id | reduce [domain...] | init [--data] | scaffold file#Type [name] | scaffold-formal docs/states/NN-name.md [--py] | install-skill [--project] [--for claude,agents,gemini|none] | version');
  if (!asked) process.exitCode = 1;
}
