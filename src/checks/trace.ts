/**
 * Fluxos × máquinas: fluxo que aponta para transição inexistente (`NN#id`) está desatualizado; transição que nenhum
 * fluxo percorre (linha **Caminho**) e que não está marcada como interna precisa de jornada.
 * Marcar interna na máquina: `<!-- transicoes-internas: 3, 7, M1.2 -->`. Linha marcada "(removida em …)" é histórico.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const TRANSITION_REF = /(?<![\w#])(\d{2})#([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)/g;

/** IDs da primeira coluna da(s) tabela(s) de "## Transições" e os marcados como internos. */
export function machineTransitions(doc: string): { ids: Set<string>; internal: Set<string> } {
  const ids = new Set<string>();
  for (const [, body] of doc.matchAll(/^##+ [^\n]*Transi[çc][^\n]*$([\s\S]*?)(?=^## |(?![\s\S]))/gm)) {
    for (const line of body.split('\n')) {
      const m = /^\|\s*([^|]+?)\s*\|/.exec(line);
      if (m && /^[A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*$/.test(m[1]) && !/\(removida em /.test(line)) ids.add(m[1]);
    }
  }
  const internal = new Set<string>();
  const decl = /<!--\s*transicoes-internas:\s*([^>]*?)\s*-->/.exec(doc);
  if (decl) for (const id of decl[1].split(',').map(s => s.trim()).filter(Boolean)) internal.add(id);
  return { ids, internal };
}

/** Referências `NN#id` nos fluxos → onde aparecem. Com `pathOnly`, só as das linhas `**Caminho:**`. */
export function flowRefs(flows: { name: string; text: string }[], { pathOnly = false } = {}): Map<string, string[]> {
  const refs = new Map<string, string[]>();
  for (const { name, text } of flows) {
    text.split('\n').forEach((line, i) => {
      if (pathOnly && !line.includes('**Caminho')) return;
      for (const m of line.matchAll(TRANSITION_REF)) {
        const key = `${m[1]}#${m[2]}`;
        if (!refs.has(key)) refs.set(key, []);
        refs.get(key)!.push(`${name}:${i + 1}`);
      }
    });
  }
  return refs;
}

export function trace(
  machines: Map<string, { ids: Set<string>; internal: Set<string> }>,
  refs: Map<string, string[]>,
  pathRefs: Map<string, string[]> = refs
): { dangling: string[]; uncovered: string[] } {
  const dangling: string[] = [];
  for (const [key, where] of refs) {
    const [nn, id] = key.split('#');
    if (!machines.get(nn)?.ids.has(id)) dangling.push(`${key} (em ${where.slice(0, 3).join(', ')})`);
  }
  const uncovered: string[] = [];
  for (const [nn, { ids, internal }] of machines) for (const id of ids) if (!pathRefs.has(`${nn}#${id}`) && !internal.has(id)) uncovered.push(`${nn}#${id}`);
  return { dangling, uncovered };
}

export function loadMachinesAndFlows(machinesDir: string, flowsDir: string, flowPattern: RegExp) {
  const machines = new Map<string, { ids: Set<string>; internal: Set<string> }>();
  const machineDocs: { name: string; text: string }[] = [];
  if (existsSync(machinesDir)) {
    for (const f of readdirSync(machinesDir).filter(f => /^\d\d-.*\.md$/.test(f)).sort()) {
      const text = readFileSync(join(machinesDir, f), 'utf8');
      machines.set(f.slice(0, 2), machineTransitions(text));
      machineDocs.push({ name: join(machinesDir, f), text });
    }
  }
  const flows = existsSync(flowsDir)
    ? readdirSync(flowsDir).filter(f => flowPattern.test(f)).sort().map(f => ({ name: join(flowsDir, f), text: readFileSync(join(flowsDir, f), 'utf8') }))
    : [];
  return { machines, machineDocs, flows, refs: flowRefs(flows), pathRefs: flowRefs(flows, { pathOnly: true }) };
}
