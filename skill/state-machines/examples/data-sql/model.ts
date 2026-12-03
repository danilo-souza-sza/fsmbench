/**
 * Model of machine 01 (the business day's partition). "Metric is the screen" pattern: the analyst sees the number and
 * a status; the truth is the right number, taken from the boundary-data generator (edges.json: each order's local day).
 * Time is a clock region (age of the day). The source's contract (at most 2 days late) is a guard on the deliveries.
 */
import { readFileSync } from 'node:fs';
import { is, region, transitions, type Config, type Model } from '../../scripts/lib/index.mjs';

export const edges = JSON.parse(readFileSync(new URL('./edges.json', import.meta.url), 'utf8')) as {
  day: string; tz: string; events: { utc: string; local_day: string; cents: number; label: string }[];
};
const N = edges.events.length;
const IDX = [...Array(N).keys()];

const { list, t } = transitions();
// 01#6: time passes (the day's age saturates at 3: from then on nothing changes)
t(['01#6'], 'age', '0', '1', 'clock.tick');
t(['01#6'], 'age', '1', '2', 'clock.tick');
t(['01#6'], 'age', '2', '3', 'clock.tick');
for (const i of IDX) {
  // 01#1: an order lands; 01#2: the same order lands again (counted once). Only while the day is < 2 days old.
  t(['01#1'], `landed_${i}`, 'NO', 'YES', `source.delivers.${i}`, is('age', '0', '1'));
  t(['01#2'], `landed_${i}`, 'YES', 'YES', `source.delivers.${i}`, is('age', '0', '1'));
  // 01#3/01#5: a run publishes what has landed so far
  t(['01#3', '01#5'], `pub_${i}`, 'NO', 'YES', 'scheduler.runs', is(`landed_${i}`, 'YES'));
}
t(['01#3'], 'status', ['no data', 'provisional'], 'provisional', 'scheduler.runs', is('age', '0', '1'));
t(['01#5'], 'status', ['no data', 'provisional', 'final'], 'final', 'scheduler.runs', is('age', '2', '3'));

const cents = (c: Config, prefix: string) => IDX.filter(i => c[`${prefix}_${i}`] === 'YES' && edges.events[i].local_day === edges.day)
  .reduce((s, i) => s + edges.events[i].cents, 0);
const show = (v: number) => `${Math.floor(v / 100)}.${String(v % 100).padStart(2, '0')}`;

export interface DayObservation { revenue: string; status: string; truth: string }

export const model: Model<DayObservation> = {
  regions: [region('age', '01', ['0', '1', '2', '3'], '0'), region('status', '01', ['no data', 'provisional', 'final'], 'no data'),
    ...IDX.flatMap(i => [region(`landed_${i}`, '01', ['NO', 'YES'], 'NO'), region(`pub_${i}`, '01', ['NO', 'YES'], 'NO')])],
  transitions: list,
  externalEvents: ['clock.tick', 'scheduler.runs', ...IDX.map(i => `source.delivers.${i}`)],
  initial: () => Object.fromEntries([['age', '0'], ['status', 'no data'], ...IDX.flatMap(i => [[`landed_${i}`, 'NO'], [`pub_${i}`, 'NO']])]),
  // 01#4: a delivery after the contract (more than 2 days late) is outside the model: the source promises it never happens
  ignoredIds: ['01#4'],
  observe: c => ({
    revenue: c.status === 'no data' ? '—' : show(cents(c, 'pub')),
    status: c.status,
    // truth only where the screen claims it: a provisional number may still change, a final one may not
    truth: c.status === 'final' ? show(cents(c, 'landed')) : 'not final'
  }),
  invariants: [{ id: 'I1', description: 'a final number is the right number', checkAt: 'always', fidelity: 'exact',
    holds: c => c.status !== 'final' || cents(c, 'pub') === cents(c, 'landed') }]
};
