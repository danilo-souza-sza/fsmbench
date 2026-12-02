/**
 * Redução por bissimulação de um modelo, por fatias (AGENTS: passo "simplificar antes de codar").
 * Cada fatia = eventos de preparação (aplicados em ordem, com os A entregues na hora) + alfabeto de eventos externos.
 * O LTS de cada fatia é completo (sem corte); o modelo inteiro costuma não caber.
 */
import { analyze, buildLTS, type Analysis, type ModelLTS, type Pair } from './bisim';
import { step, type Config, type Model } from './types';

export interface ReduceSlice {
  setup?: string[];
  events: string[];
}

export interface ReduceOptions<O> {
  /** Regiões com significado de negócio: pares que só diferem fora delas não são "suspeitos". */
  business: string[];
  /** Campos da observação que a pessoa vê na tela. */
  screen: (keyof O)[];
  /** Campos da observação que são a verdade (o que ela tem, paga, perdeu). */
  truth: (keyof O)[];
}

/** Aplica eventos em ordem, entregando os assíncronos em FIFO (estado de partida da fatia). */
export function fifo<O>(model: Model<O>, c: Config, events: string[]): Config {
  for (const e of events) for (const q = [e]; q.length; ) { const r = step(model, c, q.shift()!); c = r.config; q.push(...r.pending); }
  return c;
}

export function reduceSlice<O extends object>(model: Model<O>, slice: ReduceSlice, opts: ReduceOptions<O>, maxStates = 200_000): { lts: ModelLTS; a: Analysis } {
  const start = fifo(model, model.initial(), slice.setup || []);
  const m = { ...model, initial: () => start, externalEvents: slice.events };
  const lts = buildLTS(m, maxStates);
  return { lts, a: analyze(m, lts, opts) };
}

const cfgText = (c: Config) => Object.entries(c).map(([k, v]) => `${k}=${v}`).join(' ');
const pathText = (p: string[]) => (p.length ? p.join(' → ') : 'início');
const pairLines = (ps: Pair[], max = 5) => ps.slice(0, max).flatMap(p => [
  `    · difere em ${p.differ.join('+')}${p.count > 1 ? ` (${p.count} pares)` : ''}`,
  `      A: ${cfgText(p.configA)}  ← ${pathText(p.a)}`,
  `      B: ${cfgText(p.configB)}  ← ${pathText(p.b)}`
]).concat(ps.length > max ? [`    … +${ps.length - max} padrões`] : []);

/** Relatório curto de uma fatia: o que a pessoa nunca distingue e onde a tela mente. */
export function formatAnalysis(name: string, a: Analysis, ms?: number): string[] {
  const dec = new Map<string, number>();
  for (const p of a.decoding) dec.set(p.differ.join('+'), (dec.get(p.differ.join('+')) || 0) + 1);
  return [
    `## ${name}: ${a.configs} configurações → ${a.classes} classes (só tela: ${a.screenClasses})${ms != null ? ` em ${ms} ms` : ''}`,
    ...(a.nondeterministic ? [`  ⚠ não determinismo: ${a.nondeterministic}`] : []),
    `  fusões: ${a.merges.length ? a.merges.map(m => `${m.region} ${m.states[0]}~${m.states[1]} (${m.pairs})`).join('; ') : 'nenhuma'}`,
    `  regiões irrelevantes: ${a.irrelevantRegions.join(', ') || 'nenhuma'}`,
    // fusão = dois estados equivalentes em todo contexto; par na mesma classe = equivalentes só nesse contexto
    `  pares na mesma classe (a pessoa não distingue, mas o negócio sim): ${a.suspicious.length ? '' : 'nenhum'}`,
    ...pairLines(a.suspicious),
    `  tela igual com verdade diferente: ${dec.size ? [...dec].map(([k, n]) => `${k} (${n})`).join('; ') : 'nenhuma'}`,
    ...pairLines(a.decoding)
  ];
}
