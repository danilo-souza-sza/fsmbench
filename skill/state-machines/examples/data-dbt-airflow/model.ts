/**
 * Two models of machine 01 (business-day partition), built from the project's own config:
 * - `scheduleModel`: the Airflow schedule (catchup from dags/daily_revenue.py, lateness from dbt_project.yml) and the
 *   day's status. Airflow's own semantics are assumed, not tested: they are modeled from the DAG settings.
 * - `sqlModel`: the dbt models (dedup, local-day bucketing) against boundary orders (edges.json), for conformance.
 */
import { readFileSync } from 'node:fs';
import { and, is, region, transitions, type Config, type Model } from '../../scripts/lib/index.mjs';

const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
export const config = {
  catchup: /catchup\s*=\s*True/.test(read('./dags/daily_revenue.py')),
  lateness: Number(/lateness_days:\s*(\d+)/.exec(read('./dbt_project.yml'))![1])
};

// --- schedule ------------------------------------------------------------------------------------------------
export function scheduleModel(opts: { catchup: boolean; lateness: number }): Model<{ status: string; age: string }> {
  const L = opts.lateness;
  const ages = [...Array(L + 2).keys()].map(String); // 0..L+1 (L+1 = beyond the lookback window)
  const { list, t } = transitions();
  for (let a = 0; a <= L; a++) {
    const next = String(a + 1);
    t(['01#5'], 'age', String(a), next, 'clock.tick');
    if (a + 1 <= L) {
      // the run of the new day rebuilds D while D is inside the lookback window
      const to = a + 1 >= L ? 'final' : 'provisional';
      const at = is('age', String(a)); // guards read the state before the tick
      t([a + 1 >= L ? '01#4' : '01#3'], 'status', ['no data', 'provisional', 'final'], to, 'clock.tick', and(at, is('scheduler', 'up')));
      t(['01#6'], 'missed', ['NO', 'YES'], 'YES', 'clock.tick', and(at, is('scheduler', 'down')));
      if (a + 1 >= L) t(['01#7'], 'missed_final', 'NO', 'YES', 'clock.tick', and(at, is('scheduler', 'down')));
    }
  }
  t(['01#6'], 'scheduler', 'up', 'down', 'scheduler.fails');
  t(['01#7'], 'scheduler', 'down', 'up', 'scheduler.recovers');
  if (opts.catchup) {
    // catchup: the missed runs run when the scheduler is back
    t(['01#7'], 'status', ['no data', 'provisional', 'final'], 'final', 'scheduler.recovers', is('missed_final', 'YES'));
    t(['01#7'], 'status', ['no data', 'provisional'], 'provisional', 'scheduler.recovers', and(is('missed', 'YES'), is('missed_final', 'NO')));
    t(['01#7'], 'missed', 'YES', 'NO', 'scheduler.recovers');
    t(['01#7'], 'missed_final', 'YES', 'NO', 'scheduler.recovers');
  }
  return {
    regions: [region('age', '01', ages, '0'), region('status', '01', ['no data', 'provisional', 'final'], 'no data'),
      region('scheduler', '01', ['up', 'down'], 'up'), region('missed', '01', ['NO', 'YES'], 'NO'), region('missed_final', '01', ['NO', 'YES'], 'NO')],
    transitions: list,
    externalEvents: ['clock.tick', 'scheduler.fails', 'scheduler.recovers'],
    initial: () => ({ age: '0', status: 'no data', scheduler: 'up', missed: 'NO', missed_final: 'NO' }),
    observe: c => ({ status: c.status, age: c.age }),
    invariants: [{ id: 'I2', description: 'a day past the lookback window, with the scheduler up, is final', checkAt: 'always', fidelity: 'exact',
      holds: (c: Config) => !(c.age === String(L + 1) && c.scheduler === 'up') || c.status === 'final' }]
  };
}

// --- dbt models ----------------------------------------------------------------------------------------------
export const edges = JSON.parse(read('./edges.json')) as { day: string; events: { utc: string; local_day: string; cents: number }[] };
const IDX = [...edges.events.keys()];
const { list, t } = transitions();
for (const i of IDX) {
  t(['01#1'], `landed_${i}`, 'NO', 'YES', `source.delivers.${i}`);
  t(['01#2'], `landed_${i}`, 'YES', 'YES', `source.delivers.${i}`);
  t(['01#8'], `built_${i}`, 'NO', 'YES', 'dbt.run', is(`landed_${i}`, 'YES'));
}
const cents = (c: Config) => IDX.filter(i => c[`built_${i}`] === 'YES' && edges.events[i].local_day === edges.day).reduce((s, i) => s + edges.events[i].cents, 0);
export const sqlModel: Model<{ revenue: string }> = {
  regions: IDX.flatMap(i => [region(`landed_${i}`, '01', ['NO', 'YES'], 'NO'), region(`built_${i}`, '01', ['NO', 'YES'], 'NO')]),
  transitions: list,
  externalEvents: ['dbt.run', ...IDX.map(i => `source.delivers.${i}`)],
  initial: () => Object.fromEntries(IDX.flatMap(i => [[`landed_${i}`, 'NO'], [`built_${i}`, 'NO']])),
  observe: c => ({ revenue: String(cents(c)) }),
  invariants: []
};
