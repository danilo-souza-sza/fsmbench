/**
 * O que uma mudança toca: para cada arquivo de código alterado desde `base`, as transições das máquinas que o citam,
 * os fluxos cujo **Caminho** passa por elas, e as citações que a mudança deixou velhas (símbolo inexistente ou teste
 * citado `arquivo › nome do teste` que não existe mais). Só avisa; quem decide é quem muda.
 */
import { execSync } from 'node:child_process';
import { checkRefs, readText, type RefProblem } from './symbols';
import { TRANSITION_REF } from './trace';

export function changedFiles(base: string, root = '.'): string[] {
  const run = (cmd: string) => { try { return execSync(cmd, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); } catch { return []; } };
  return [...new Set([...run(`git diff --name-only ${base}`), ...run('git ls-files --others --exclude-standard')])];
}

const TEST_REF = /`?((?:[\w.-]+\/)*[\w.-]+\.(?:test|spec)\.[tj]sx?|(?:[\w.-]+\/)*test_[\w-]+\.py|(?:[\w.-]+\/)*[\w-]+_test\.py)\s*›\s*([^`|]+)`?/g;

export interface ImpactReport {
  /** arquivo alterado → transições `NN#id` cujas linhas o citam */
  transitions: Map<string, string[]>;
  /** transição → fluxos (arquivo:linha) cujo Caminho passa por ela */
  flowsByTransition: Map<string, string[]>;
  staleRefs: RefProblem[];
  staleTests: string[];
}

export function impact(
  changed: string[],
  machineDocs: { name: string; text: string }[],
  flows: { name: string; text: string }[],
  allDocs: { name: string; text: string }[],
  files: string[]
): ImpactReport {
  const code = changed.filter(f => !f.endsWith('.md'));
  const transitions = new Map<string, string[]>();
  for (const { name, text } of machineDocs) {
    const nn = /(\d\d)-[^/]*\.md$/.exec(name)?.[1];
    if (!nn) continue;
    for (const line of text.split('\n')) {
      const id = /^\|\s*([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)\s*\|/.exec(line)?.[1];
      if (!id) continue;
      for (const f of code) if (line.includes(f) || line.includes(f.split('/').pop()! + '#')) {
        if (!transitions.has(f)) transitions.set(f, []);
        transitions.get(f)!.push(`${nn}#${id}`);
      }
    }
  }
  const wanted = new Set([...transitions.values()].flat());
  const flowsByTransition = new Map<string, string[]>();
  for (const { name, text } of flows) {
    text.split('\n').forEach((line, i) => {
      if (!line.includes('**Caminho')) return;
      for (const m of line.matchAll(TRANSITION_REF)) {
        const key = `${m[1]}#${m[2]}`;
        if (!wanted.has(key)) continue;
        if (!flowsByTransition.has(key)) flowsByTransition.set(key, []);
        flowsByTransition.get(key)!.push(`${name}:${i + 1}`);
      }
    });
  }
  const { problems: staleRefs } = checkRefs(allDocs, { files, readFile: readText, only: code });
  const staleTests: string[] = [];
  const unquote = (s: string) => s.replace(/["“”]/g, '');
  for (const { name, text } of allDocs) {
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(TEST_REF)) {
        const file = files.find(f => f === m[1] || f.endsWith('/' + m[1]));
        if (!file || !code.includes(file)) continue;
        const src = readText(file);
        if (src == null) continue;
        // `arquivo › describe › teste`: compara só o nome do teste (último trecho), sem aspas dos dois lados
        const title = unquote(m[2].split('›').pop()!).split('…')[0].trim().slice(0, 30);
        if (title.length >= 8 && !unquote(src).includes(title)) staleTests.push(`${name}:${i + 1} cita teste inexistente: ${m[1]} › ${title}…`);
      }
    });
  }
  return { transitions, flowsByTransition, staleRefs, staleTests };
}
