/** Formal model of the partition (machine 01): the specification of the right behavior, deduplicating batches. */
import { A, and, is, region, transitions } from '../../scripts/lib/index.mjs';
import type { Config, Invariant, Model } from '../../scripts/lib/index.mjs';

export interface LoadObservation { state: string; rows: string }

const BATCHES = ['1', '2'] as const;
const { list, t } = transitions();

// 01#1, 01#2: starts (or restarts) from scratch and requests the batches
t(['01#1'], 'partition', 'pending', 'loading', 'job.starts', undefined, A('source.batch.1', 'source.batch.2'));
t(['01#2'], 'partition', 'failed', 'loading', 'job.starts', undefined, A('source.batch.1', 'source.batch.2'));
for (const n of BATCHES) t(['01#2'], `batch_${n}`, 'YES', 'NO', 'job.starts', is('partition', 'failed'));
// 01#3
t(['01#3'], 'partition', 'loading', 'failed', 'job.fails');
// 01#4, 01#5: a batch arrives; outside `loading` or repeated it does nothing (01#6, 01#7: modeled by absence)
for (const n of BATCHES) {
  const other = BATCHES.find(x => x !== n)!;
  t(['01#4'], `batch_${n}`, 'NO', 'YES', `source.batch.${n}`, is('partition', 'loading'));
  t(['01#5'], 'partition', 'loading', 'loaded', `source.batch.${n}`, and(is(`batch_${n}`, 'NO'), is(`batch_${other}`, 'YES')));
}

/** What the operator sees on the dashboard (machine column "What the operator sees") — the screen is the text, not the state name. */
const SCREEN: Record<string, string> = { pending: 'pending', loading: 'loading', loaded: 'loaded', failed: 'failed' };

const rows = (c: Config) => BATCHES.filter(n => c[`batch_${n}`] === 'YES').length * 10;

const invariants: Invariant[] = [
  { id: 'I1', description: 'loaded = exactly 20 rows', checkAt: 'always', fidelity: 'exact', holds: c => c.partition !== 'loaded' || rows(c) === 20 },
  { id: 'I2', description: 'with nothing in flight, never stuck loading', checkAt: 'quiescent', fidelity: 'exact', holds: c => c.partition !== 'loading' }
];

export const loadModel: Model<LoadObservation> = {
  regions: [region('partition', '01', ['pending', 'loading', 'loaded', 'failed'], 'pending'), ...BATCHES.map(n => region(`batch_${n}`, '01', ['NO', 'YES'], 'NO'))],
  transitions: list,
  externalEvents: ['job.starts', 'job.fails'],
  initial: () => ({ partition: 'pending', batch_1: 'NO', batch_2: 'NO' }),
  ignoredIds: ['01#6', '01#7'], // late or repeated batch: nothing happens (modeled by absence)
  observe: c => ({ state: SCREEN[c.partition], rows: String(rows(c)) }),
  invariants
};

/** What the Python driver returns from `observe`. */
export const abstractLoad = (c: Config) => ({ state: SCREEN[c.partition], rows: String(rows(c)) });
