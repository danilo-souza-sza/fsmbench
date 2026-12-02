/** Modelo formal da partição (máquina 01): a especificação do comportamento certo, com deduplicação de lotes. */
import { A, and, is, region, transitions } from '../../scripts/lib/index.mjs';
import type { Config, Invariant, Model } from '../../scripts/lib/index.mjs';

export interface CargaObservation { estado: string; linhas: string }

const LOTES = ['1', '2'] as const;
const { list, t } = transitions();

// 01#1, 01#2: inicia (ou recomeça) do zero e pede os lotes
t(['01#1'], 'particao', 'pending', 'loading', 'job.inicia', undefined, A('fonte.lote.1', 'fonte.lote.2'));
t(['01#2'], 'particao', 'failed', 'loading', 'job.inicia', undefined, A('fonte.lote.1', 'fonte.lote.2'));
for (const n of LOTES) t(['01#2'], `lote_${n}`, 'SIM', 'NAO', 'job.inicia', is('particao', 'failed'));
// 01#3
t(['01#3'], 'particao', 'loading', 'failed', 'job.falha');
// 01#4, 01#5, 01#6, 01#7: lote chega; fora de `loading` ou repetido não faz nada (nenhuma transição)
for (const n of LOTES) {
  const outro = LOTES.find(x => x !== n)!;
  t(['01#4'], `lote_${n}`, 'NAO', 'SIM', `fonte.lote.${n}`, is('particao', 'loading'));
  t(['01#5'], 'particao', 'loading', 'loaded', `fonte.lote.${n}`, and(is(`lote_${n}`, 'NAO'), is(`lote_${outro}`, 'SIM')));
}

/** O que o operador vê no painel (coluna "O que o operador vê" da máquina) — a tela é o texto, não o nome do estado. */
const TELA: Record<string, string> = { pending: 'pendente', loading: 'carregando', loaded: 'carregada', failed: 'falhou' };

const linhas = (c: Config) => LOTES.filter(n => c[`lote_${n}`] === 'SIM').length * 10;

const invariants: Invariant[] = [
  { id: 'I1', description: 'carregada = exatamente 20 linhas', checkAt: 'sempre', fidelity: 'exata', holds: c => c.particao !== 'loaded' || linhas(c) === 20 },
  { id: 'I2', description: 'sem nada a caminho, não fica carregando', checkAt: 'quiescente', fidelity: 'exata', holds: c => c.particao !== 'loading' }
];

export const cargaModel: Model<CargaObservation> = {
  regions: [region('particao', '01', ['pending', 'loading', 'loaded', 'failed'], 'pending'), ...LOTES.map(n => region(`lote_${n}`, '01', ['NAO', 'SIM'], 'NAO'))],
  transitions: list,
  externalEvents: ['job.inicia', 'job.falha'],
  initial: () => ({ particao: 'pending', lote_1: 'NAO', lote_2: 'NAO' }),
  ignoredIds: ['01#6', '01#7'], // lote atrasado ou repetido: nada acontece (modelado por ausência)
  observe: c => ({ estado: TELA[c.particao], linhas: String(linhas(c)) }),
  invariants
};

/** O que o driver Python devolve em `observe`. */
export const abstractCarga = (c: Config) => ({ estado: TELA[c.particao], linhas: String(linhas(c)) });

