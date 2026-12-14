import { describe, it, expect } from 'vitest';
import { declaredStates, missingStates } from '../src/checks/states';
import { checkRefs, hasSymbol } from '../src/checks/symbols';
import { flowRefs, machineTransitions, trace } from '../src/checks/trace';
import { A, is, missingModelIds, region, transitions, unmodeledMachineIds, withExternalDeliveries } from '../src/formal/build';
import { conform, randomScripts, scriptCoverage, uniqueScripts, type Divergence, type Driver } from '../src/conformance/driver';
import { reduceSlice, formatAnalysis } from '../src/formal/reduce';
import { explore } from '../src/formal/explore';
import { compactRow, impact, nodeOf, rowsOf } from '../src/checks/impact';
import { neighbors } from '../src/checks/neighbors';
import { neighborDiagram, parseTransitions, stateDiagram } from '../src/checks/diagram';

const TS = `
export type Status = 'pending' | 'paid' | 'cancelled';
export interface Order {
  id: string;
  phase?: 'open' | 'closed';
}
export class Till {
  async charge(amount: number) {}
}
app.post('/api/orders', handler);
`;

const PY = `
from enum import Enum, StrEnum, auto
from typing import Literal, TypeAlias

class Load(str, Enum):
    PENDING = "pending"
    LOADED = "loaded"  # written
    LATE = 'late'

class Stage(Enum):
    READ = auto()
    WRITE = auto()

class Mode(StrEnum):
    FULL = "full"

Origin = Literal["api", "file"]
Target: TypeAlias = Literal['bq', 'gcs']

@dataclass
class Partition:
    date: str
    state: Literal["open", "closed"]

    async def reload(self) -> None:
        ...

def process_batch(batch):
    pass

@app.post("/api/loads")
def create(): ...
`;

describe('states declared in code (TS and Python)', () => {
  it('TypeScript: union and interface field', () => {
    expect(declaredStates(TS, 'a.ts', 'Status')).toEqual(['pending', 'paid', 'cancelled']);
    expect(declaredStates(TS, 'a.ts', 'Order.phase')).toEqual(['open', 'closed']);
  });

  it('Python: Enum by value, auto() by name, StrEnum, Literal, TypeAlias and class field', () => {
    expect(declaredStates(PY, 'm.py', 'Load')).toEqual(['pending', 'loaded', 'late']);
    expect(declaredStates(PY, 'm.py', 'Stage')).toEqual(['READ', 'WRITE']);
    expect(declaredStates(PY, 'm.py', 'Mode')).toEqual(['full']);
    expect(declaredStates(PY, 'm.py', 'Origin')).toEqual(['api', 'file']);
    expect(declaredStates(PY, 'm.py', 'Target')).toEqual(['bq', 'gcs']);
    expect(declaredStates(PY, 'm.py', 'Partition.state')).toEqual(['open', 'closed']);
    expect(declaredStates(PY, 'm.py', 'DoesNotExist')).toBeNull();
  });

  it('a machine missing a code state is reported', () => {
    const doc = `<!-- code-states: load.py#Load, order.ts#Status -->\n## States\n| State | Output |\n|---|---|\n| loaded | |\n| \`pending\` | |\n| \`paid\` | |\n## Transitions\n`;
    const r = missingStates(doc, f => (f.endsWith('.py') ? PY : TS));
    expect(r.missing).toEqual(["load.py#Load → 'late'", "order.ts#Status → 'cancelled'"]);
    expect(r.unresolved).toEqual([]);
  });

  it('a value in backticks inside a composite state definition or a variables table counts (large-app style)', () => {
    const doc = "<!-- code-states: order.ts#Status -->\n## States\n| Variable | Values |\n|---|---|\n| `status` | `'pending'` \\| `'paid'` |\n\n| State | Definition |\n|---|---|\n| Closed | `status = 'cancelled'` |\n## Transitions\n";
    expect(missingStates(doc, () => TS).missing).toEqual([]);
  });

  it('the Portuguese tokens are still accepted (estados-do-codigo, ## Estados)', () => {
    const doc = `<!-- estados-do-codigo: order.ts#Status -->\n## Estados\n| Estado |\n|---|\n| \`pending\` |\n| \`paid\` |\n## Transições\n`;
    expect(missingStates(doc, () => TS).missing).toEqual(["order.ts#Status → 'cancelled'"]);
  });
});

describe('file#symbol citations (TS and Python)', () => {
  it('TS and Python symbols, methods and routes', () => {
    expect(hasSymbol(TS, 'Till.charge', 'a.ts')).toBe(true);
    expect(hasSymbol(TS, 'POST /api/orders', 'a.ts')).toBe(true);
    expect(hasSymbol(PY, 'Partition.reload', 'm.py')).toBe(true);
    expect(hasSymbol(PY, 'Partition.state', 'm.py')).toBe(true);
    expect(hasSymbol(PY, 'process_batch', 'm.py')).toBe(true);
    expect(hasSymbol(PY, 'POST /api/loads', 'm.py')).toBe(true);
    expect(hasSymbol(PY, 'Partition.delete', 'm.py')).toBe(false);
  });

  it('document with a broken citation and a resolved short path', () => {
    const docs = [{ name: 'docs/x.md', text: 'See `load.py#process_batch` and `src/a.ts#Till.refund`.\n```\nignored: a.ts#Nothing\n```' }];
    const files = ['jobs/load.py', 'src/a.ts'];
    const r = checkRefs(docs, { files, readFile: f => (f.endsWith('.py') ? PY : TS) });
    expect(r.total).toBe(2);
    expect(r.problems.map(p => p.problem)).toEqual(['missing symbol: Till.refund']);
  });
});

describe('flows × machines', () => {
  const machine = `## Transitions\n| # | From → To |\n|---|---|\n| 1 | A → B |\n| 2 | B → C |\n| 3 | C → D (removed on 2026-12-02) |\n| 4 | internal |\n<!-- internal-transitions: 4 -->\n`;
  it('a removed transition needs no journey; a reference to a missing transition and a transition without a journey are reported', () => {
    const machines = new Map([['01', machineTransitions(machine)]]);
    const flows = [{ name: 'f.md', text: '- **Path:** 01#1 → 01#9\n- note: 01#2' }];
    const { dangling, uncovered } = trace(machines, flowRefs(flows), flowRefs(flows, { pathOnly: true }));
    expect(dangling).toEqual(['01#9 (in f.md:1)']);
    expect(uncovered).toEqual(['01#2']);
  });

  it('the Portuguese tokens are still accepted (**Caminho**, transicoes-internas, removida em)', () => {
    const pt = `## Transições\n| # |\n|---|\n| 1 | A |\n| 2 | B (removida em 2026-12-02) |\n| 3 | C |\n<!-- transicoes-internas: 3 -->\n`;
    const machines = new Map([['01', machineTransitions(pt)]]);
    const flows = [{ name: 'f.md', text: '- **Caminho:** 01#1' }];
    expect(trace(machines, flowRefs(flows), flowRefs(flows, { pathOnly: true }))).toEqual({ dangling: [], uncovered: [] });
  });
});

describe('impact of a change', () => {
  it('links changed file → transition → flow and reports a cited test that disappeared (with quotes and in Python too)', () => {
    const machineDocs = [{ name: 'docs/states/01-load.md', text: '| 1 | A → B | `jobs/load.py#process_batch` |' }];
    const flows = [{ name: 'docs/flows/01-x.md', text: '- **Path:** 01#1' }];
    const docs = [{ name: 'docs/states/01-load.md', text: 'test: `test_load.py › "Batch" repeated does not count twice` and `test_load.py › a test that was deleted`' }];
    const files = ['jobs/load.py', 'tests/test_load.py'];
    const r = impact(['jobs/load.py', 'tests/test_load.py'], machineDocs, flows, docs, files);
    expect(r.transitions.get('jobs/load.py')).toEqual(['01#1']);
    expect(r.flowsByTransition.get('01#1')).toEqual(['docs/flows/01-x.md:1']);
    // without the real file on disk, readText returns null: no test is reported (it doesn't invent problems)
    expect(r.staleTests).toEqual([]);
  });
});

describe('reading one row instead of the whole machine', () => {
  it('finds the transition row by id (Transitions section first) and summarizes it as From → To · Trigger · Channel', () => {
    const machine = [
      '## States', '| 2 | row of another table |',
      '## Transitions', '### Sub-machine', '| # | From → To | Trigger | Channel | Condition |', '|---|---|---|---|---|',
      '| 2 | open → paid | W | A | paid |', '| M1.4 | x → y | T | S | — |',
      '## Channels', '| A1 | only here |',
    ].join('\n');
    expect(rowsOf(machine, '2')).toEqual(['| 2 | open → paid | W | A | paid |']);
    expect(rowsOf(machine, 'M1.4')).toHaveLength(1);
    expect(rowsOf(machine, 'A1')).toEqual(['| A1 | only here |']);
    expect(rowsOf(machine, '99')).toEqual([]);
    expect(compactRow(rowsOf(machine, '2')[0])).toBe('open → paid · W · A');
    expect(compactRow('| 1 | ' + 'a'.repeat(200) + ' | U | S |', 20)).toHaveLength(20);
  });
});

describe('reading one flow node instead of the whole flow', () => {
  it('returns only the text of the node asked for and lists its sub-nodes', () => {
    const flow = [
      '### PAY.CHECKOUT — Payment', 'parent body', '##### Detail with no id', 'still the parent',
      '#### PAY.CHECKOUT.PIX — PIX', 'pix body',
      '#### PAY.CHECKOUT.CARD — Card', 'card body',
      '### PAY.PLAN — Subscription', 'another node',
    ].join('\n');
    expect(nodeOf(flow, 'PAY.CHECKOUT')).toEqual({
      text: '### PAY.CHECKOUT — Payment\nparent body\n##### Detail with no id\nstill the parent',
      children: ['PAY.CHECKOUT.PIX', 'PAY.CHECKOUT.CARD'],
    });
    expect(nodeOf(flow, 'PAY.CHECKOUT.PIX')).toEqual({ text: '#### PAY.CHECKOUT.PIX — PIX\npix body', children: [] });
    expect(nodeOf(flow, 'PAY.MISSING')).toBeNull();
    // an id with no dot is a node too; an ordinary heading is not
    expect(nodeOf('## States\n#### PURCHASE — Pay\nbody', 'PURCHASE')?.text).toBe('#### PURCHASE — Pay\nbody');
    expect(nodeOf('## States\nbody', 'S')).toBeNull();
  });
});

describe('neighbors of a transition', () => {
  const machineDocs = [
    { name: 'docs/states/01-plan.md', text: [
      '## States', '| **PAST_DUE** | sees the button; 02#1 refuses the purchase |',
      '## Transitions',
      '| 1 | trial → expired | T | S | `src/billing.ts#expire` |',
      '| 2 | active → past_due | W | A | then 02#1 answers 409; `src/billing.ts#view` |',
    ].join('\n') },
    { name: 'docs/states/02-session.md', text: [
      '## Transitions',
      '| 1 | [*] → open | U: "Subscribe" | S | `routes.ts#POST /checkout`, `src/billing.ts#view` |',
      '| 2 | open → paid | W | A | after 02#1; `pay.ts#confirm` |',
      '| 3 | open → expired | T | A | `pay.ts#confirm` |',
    ].join('\n') },
  ];
  const flows = [{ name: 'docs/flows/01-buy.md', text: '### BUY.PLAN — Subscribe\n- **Path:** 02#1 → 02#2\n##### Detail\nmore\n## Other\n02#3 outside a node' }];
  const docs = [...machineDocs, ...flows, { name: 'docs/states/INTERACTIONS.md', text: '| A7 | 02#1 × 01#2: order analysis |\n| A9 | payment confirmation × expiry | `src/pay.ts#confirm` |' }];

  it('diagram: the Transitions table becomes Mermaid; one transition is drawn with its neighbors in other machines', () => {
    const table = ['## Transitions',
      '| 1 | `a`/`b` → `c` | pays: now | S |', '| 2 | `c` ⇄ `d` | toggles | A |', '| 3 | `c`/`d` → same | late | A |',
      '| 4 | — → `a` (new) | starts | S |', '| ~~5~~ | `a` → `z` | old *(removed on 01/02)* | S |', '## Invariants', '| 9 | `x` → `y` | not a transition | S |'].join('\n');
    expect(parseTransitions(table).map(t => `${t.id}:${t.from}>${t.to}`)).toEqual(['1:a,b>c', '2:c>d', '2:d>c', '3:c>c', '3:d>d', '4:[*]>a']);
    const drawing = stateDiagram({ name: 'docs/states/09-x.md', text: table });
    expect(drawing).toContain('s2 --> s1: 1 · pays now (S)'); // ":" would end the label
    expect(drawing).toContain('[*] --> s0: 4 · starts (S)');
    const linked = neighborDiagram('02#1', machineDocs, flows, docs)!;
    expect(linked).toContain('m02s0(["●"])'); // [*] = the start
    expect(linked).toContain('subgraph M01'); // 01#2, in another machine, cites 02#1
    expect(linked).toContain('t02_1 -. "cites 02#35;1" .- t01_2');
    expect(linked).toContain('style t02_1 stroke-width:3px');
    expect(neighborDiagram('02#99', machineDocs, flows, docs)).toBeNull();
  });

  it('one hop: what the row cites, who cites it, who shares a symbol, the flow nodes and the other mentions', () => {
    const r = neighbors('02#1', machineDocs, flows, docs);
    expect(r.found).toBe(true);
    expect(r.transitions.map(n => [n.ref, n.hop, n.via])).toEqual([
      ['01#2', 1, 'cites 02#1'],
      ['02#2', 1, 'cites 02#1'],
    ]);
    expect(r.flows.get('02#1')).toEqual(['docs/flows/01-buy.md › BUY.PLAN']);
    expect(r.flows.get('02#2')).toEqual(['docs/flows/01-buy.md › BUY.PLAN']);
    // a States row and an interactions row cite it: listed, with the row id when there is one
    expect(r.mentions).toEqual(['docs/states/01-plan.md:2', 'docs/states/INTERACTIONS.md › A7']);
    expect(r.sameCode).toEqual([]);
  });

  it('walks further with depth, and a reference outside any flow node is located by line', () => {
    const r = neighbors('01#2', machineDocs, flows, docs, { depth: 2 });
    expect(r.transitions.map(n => [n.ref, n.hop])).toEqual([['02#1', 1], ['02#2', 2]]);
    expect(neighbors('02#3', machineDocs, flows, docs).flows.get('02#3')).toEqual(['docs/flows/01-buy.md:6']);
    // 02#3 shares pay.ts#confirm with 02#2
    expect(neighbors('02#3', machineDocs, flows, docs).transitions).toEqual([{ ref: '02#2', hop: 1, via: 'shares pay.ts#confirm with 02#3' }]);
  });

  it('a symbol cited by too many transitions is reported as a hub and not walked', () => {
    const r = neighbors('02#3', machineDocs, flows, docs, { hub: 0 });
    expect(r.transitions).toEqual([]);
    expect(r.hubs).toEqual(['pay.ts#confirm (2 transitions)']);
    expect(r.sameCode).toEqual([]);
  });

  it('lists the interaction rows that cite the same code as the transition, even with no transition id in them', () => {
    expect(neighbors('02#3', machineDocs, flows, docs).sameCode).toEqual(['docs/states/INTERACTIONS.md › A9']);
  });

  it('starts from a file#symbol citation (with or without the folder) and says when nothing is found', () => {
    expect(neighbors('billing.ts#view', machineDocs, flows, docs).transitions.map(n => n.ref)).toEqual(['01#2', '02#1']);
    expect(neighbors('src/billing.ts#view', machineDocs, flows, docs, { depth: 2 }).transitions.map(n => [n.ref, n.hop])).toEqual([['01#2', 1], ['02#1', 1], ['02#2', 2]]);
    expect(neighbors('09#9', machineDocs, flows, docs).found).toBe(false);
  });
});

describe('fixes from the first validation with a fresh agent', () => {
  it('a state only mentioned in another state\'s description does not count (it used to pass as a substring)', () => {
    const doc = "<!-- code-states: order.ts#Status -->\n## States\n| State | Output |\n|---|---|\n| `pending` | waiting |\n| `paid` | paid, not cancelled |\n## Transitions\n";
    expect(missingStates(doc, () => TS).missing).toEqual(["order.ts#Status → 'cancelled'"]);
  });

  it('a documented state that no type declares becomes a warning (derived or not coded yet)', () => {
    const doc = "<!-- code-states: order.ts#Status -->\n## States\n|---|\n| State |\n| `pending` |\n| `paid` |\n| `cancelled` |\n| `refunding` |\n## Transitions\n";
    const r = missingStates(doc, () => TS);
    expect(r.missing).toEqual([]);
    expect(r.extra).toEqual(['refunding']);
  });

  const { list, t } = transitions();
  t(['01#1'], 'p', 'a', 'b', 'pays', undefined, A('confirms'));
  t(['01#2'], 'p', 'b', 'c', 'confirms');
  const m = { regions: [region('p', '01', ['a', 'b', 'c'], 'a')], transitions: list, externalEvents: ['pays'], initial: () => ({ p: 'a' }), observe: (c: any) => c, invariants: [] };

  it('model IDs checked against the machine table', () => {
    expect(missingModelIds(m, [{ nn: '01', text: '## Transitions\n| # |\n| 1 | a → b |\n' }])).toEqual(['01#2']);
    expect(missingModelIds(m, [{ name: 'docs/states/01-x.md', text: '## Transitions\n| # |\n| 1 | a → b |\n| 2 | b → c |\n' }])).toEqual([]);
  });

  it('slice with external deliveries: the model loses its A emissions, and the delivery becomes a slice event', () => {
    expect(withExternalDeliveries(m).transitions[0].emits).toEqual([]);
    expect(m.transitions[0].emits).toEqual([{ event: 'confirms', channel: 'A' }]);
  });

  it('scripts with a message nobody asked for (trust boundary)', () => {
    const scripts = randomScripts(m, ['pays'], { runs: 50, depth: 5, seed: 1, unsolicited: { events: ['confirms'], probability: 0.3 } });
    // `>confirms` also shows up before any `pays` (nobody asked)
    expect(scripts.some(s => s.indexOf('>confirms') >= 0 && s.indexOf('>confirms') < Math.max(0, s.indexOf('pays')))).toBe(true);
  });
});

describe('fixes from the second validation', () => {
  const { list, t } = transitions();
  t(['01#1'], 'p', 'a', 'b', 'pays', undefined, A('confirms'));
  t(['01#2'], 'p', 'b', 'c', 'confirms');
  t(['01#3'], 'p', 'a', 'x', 'cancels');
  t(['01#3'], 'p', 'b', 'x', 'cancels');
  const m = { regions: [region('p', '01', ['a', 'b', 'c', 'x'], 'a')], transitions: list, externalEvents: ['pays', 'cancels'], initial: () => ({ p: 'a' }), observe: (c: any) => ({ screen: c.p }), invariants: [] };

  /** Code with a defect: a confirmation after the cancellation "revives" the order. */
  const code = (): Driver => {
    let s = 'a';
    return {
      async reset() { s = 'a'; },
      async apply(e) { if (e === 'pays' && s === 'a') s = 'b'; else if (e === 'cancels' && (s === 'a' || s === 'b')) s = 'x'; else if (e === '>confirms' && (s === 'b' || s === 'x')) s = 'c'; },
      async observe() { return { screen: s }; },
      async close() {}
    };
  };

  it('machine × model in both directions: a machine transition without a model is reported', () => {
    const doc = { name: 'docs/states/01-p.md', text: '## Transitions\n| # |\n| 1 | a |\n| 2 | b |\n| 3 | c |\n| 4 | d |\n| 5 | (removed on 2026-01-01) |\n' };
    expect(unmodeledMachineIds(m, [doc])).toEqual(['01#4']);
    expect(unmodeledMachineIds(m, [doc], ['01#4'])).toEqual([]);
    expect(unmodeledMachineIds({ ...m, ignoredIds: ['01#4'] }, [doc])).toEqual([]);
    expect(missingModelIds({ ...m, ignoredIds: ['01#9'] }, [doc])).toEqual(['01#9']);
  });

  it('a wrong event or field name does not pass silently', async () => {
    expect(() => randomScripts(m, ['payss'], { runs: 1, depth: 2 })).toThrow(/outside the model's externalEvents/);
    await expect(conform(m, code(), [['pays']], c => m.observe(c), ['screeen'])).rejects.toThrow(/exists neither in the model nor in the code/);
    expect(() => randomScripts(m, ['pays'], { runs: 1, depth: 2, unsolicited: { events: ['confirmss'], probability: 0.5 } })).toThrow(/never emits/);
  });

  it('explore reports an external event the scenario does not visit', () => {
    const r = explore(m, { name: 's', description: '', alphabet: ['pays'], maxExternal: 2 }, { maxDepth: 4, maxQueue: 2, maxStates: 1000, historyEvents: new Set(), faults: { name: 'n', canDuplicate: () => false, canDrop: () => false } });
    expect(r.outsideAlphabet).toEqual(['cancels']);
  });

  it('onlyWhenEnabled: event drawn only when the model accepts it', () => {
    const scripts = randomScripts(m, ['pays', 'cancels'], { runs: 40, depth: 4, seed: 2, onlyWhenEnabled: ['pays'] });
    for (const s of scripts) expect(s.filter(e => e === 'pays').length).toBeLessThanOrEqual(1);
  });

  it('minimal script, and a known defect that does not hide the others', async () => {
    const scripts = [['pays', 'pays', 'cancels', 'cancels', '>confirms']];
    const d = await conform(m, code(), scripts, c => m.observe(c), ['screen']);
    expect(d?.script).toEqual(['pays', 'cancels', '>confirms']);
    const known: Divergence[] = [];
    const isKnown = (x: Divergence) => x.field === 'screen' && x.model === 'x' && x.code === 'c';
    expect(await conform(m, code(), scripts, c => m.observe(c), ['screen'], { known: isKnown, onKnown: x => known.push(x) })).toBeNull();
    expect(known).toHaveLength(1);
    expect(known[0].script).toEqual(['pays', 'cancels', '>confirms']);
  });

  it('the reduction report shows the pairs the person cannot tell apart, with configuration and path', () => {
    const { list: l2, t: t2 } = transitions();
    t2(['02#1'], 'q', 'new', 'cancelled', 'cancels', is('q', 'new'));
    t2(['02#2'], 'q', 'new', 'paid', 'pays');
    t2(['02#3'], 'q', 'paid', 'refunded', 'cancels');
    const screen = (q: string) => (q === 'new' ? 'open' : q === 'paid' ? 'paid' : 'cancelled');
    const m2 = { regions: [region('q', '02', ['new', 'paid', 'cancelled', 'refunded'], 'new')], transitions: l2, externalEvents: ['pays', 'cancels'],
      initial: () => ({ q: 'new' }), observe: (c: any) => ({ screen: screen(c.q), refunded: String(c.q === 'refunded') }), invariants: [] };
    const { a } = reduceSlice(m2, { events: ['pays', 'cancels'] }, { business: ['q'], screen: ['screen'], truth: ['refunded'] });
    const out = formatAnalysis('x', a).join('\n');
    expect(out).toMatch(/same screen, different truth: refunded/);
    expect(out).toMatch(/A: q=\w+ .*← /);
  });
});

describe('data profile: citations to SQL, YAML, JSON and Airflow DAGs', () => {
  const SQL = `-- daily revenue\nwith orders as (select * from {{ ref('stg_orders') }}),\n/* old_col */\nfinal as (select order_day, sum(amount_cents) / 100.0 as revenue from orders group by order_day)\nselect * from final\n{# ghost_col #}`;
  const YML = `version: 2\nmodels:\n  - name: daily_revenue\n    columns:\n      - name: revenue\n        tests:\n          - not_null\n  - name: stg_orders\nvars:\n  lateness_days: 2\n`;
  const JSN = `{"schedule": {"daily": {"cron": "0 6 * * *"}}, "jobs": [{"name": "load", "retries": 2}]}`;
  const DAG = `with DAG(\n    "daily_revenue",\n    schedule="@daily",\n    catchup=False, max_active_runs=1,\n) as dag:\n    load = PythonOperator(task_id="load_orders", python_callable=run)\n\n@task\ndef build_metrics():\n    ...\n`;

  it('SQL: identifier present outside comments, case-insensitive', () => {
    expect(hasSymbol(SQL, 'revenue', 'models/daily_revenue.sql')).toBe(true);
    expect(hasSymbol(SQL, 'FINAL.order_day', 'models/daily_revenue.sql')).toBe(true);
    expect(hasSymbol(SQL, 'old_col', 'models/daily_revenue.sql')).toBe(false);
    expect(hasSymbol(SQL, 'ghost_col', 'models/daily_revenue.sql')).toBe(false);
    expect(hasSymbol(SQL, 'rev', 'models/daily_revenue.sql')).toBe(false);
  });

  it('YAML: key path, and dbt list items by name', () => {
    expect(hasSymbol(YML, 'models.daily_revenue.columns.revenue', 'models/schema.yml')).toBe(true);
    expect(hasSymbol(YML, 'vars.lateness_days', 'models/schema.yml')).toBe(true);
    expect(hasSymbol(YML, 'models.daily_revenue.columns.orders', 'models/schema.yml')).toBe(false);
    expect(hasSymbol(YML, 'vars.revenue', 'models/schema.yml')).toBe(false);
  });

  it('JSON: key path, arrays by name', () => {
    expect(hasSymbol(JSN, 'schedule.daily.cron', 'schedule.json')).toBe(true);
    expect(hasSymbol(JSN, 'jobs.load.retries', 'schedule.json')).toBe(true);
    expect(hasSymbol(JSN, 'schedule.weekly', 'schedule.json')).toBe(false);
    expect(hasSymbol('{not json', 'a', 'x.json')).toBe(false);
  });

  it('Airflow DAG: inline keyword settings, operator task ids and TaskFlow tasks', () => {
    expect(hasSymbol(DAG, 'catchup', 'dags/daily.py')).toBe(true);
    expect(hasSymbol(DAG, 'max_active_runs', 'dags/daily.py')).toBe(true);
    expect(hasSymbol(DAG, 'load_orders', 'dags/daily.py')).toBe(true);
    expect(hasSymbol(DAG, 'build_metrics', 'dags/daily.py')).toBe(true);
    expect(hasSymbol(DAG, 'retries', 'dags/daily.py')).toBe(false);
    expect(hasSymbol(DAG, 'daily_revenue', 'dags/daily.py')).toBe(true);
    expect(hasSymbol(SQL, 'daily_revenue', 'models/marts/daily_revenue.sql')).toBe(true);
    expect(hasSymbol(SQL, 'stg_orders_v2', 'models/marts/daily_revenue.sql')).toBe(false);
  });

  it('the citation regex now picks data files, and a missing one is reported', () => {
    const docs = [{ name: 'docs/x.md', text: 'See `models/daily_revenue.sql#revenue`, `models/schema.yml#vars.lateness_days`, `schedule.json#jobs.load` and `models/nofile.sql#x`.' }];
    const files = ['models/daily_revenue.sql', 'models/schema.yml', 'schedule.json'];
    const src: Record<string, string> = { 'models/daily_revenue.sql': SQL, 'models/schema.yml': YML, 'schedule.json': JSN };
    const r = checkRefs(docs, { files, readFile: f => src[f] ?? null });
    expect(r.total).toBe(4);
    expect(r.problems.map(p => `${p.ref} → ${p.problem}`)).toEqual(['models/nofile.sql#x → file does not exist']);
  });
});

describe('faster conformance, same verdicts', () => {
  const { list, t } = transitions();
  t(['01#1'], 'p', 'a', 'b', 'pays', undefined, A('confirms'));
  t(['01#2'], 'p', 'b', 'c', 'confirms');
  t(['01#3'], 'p', ['a', 'b'], 'x', 'cancels');
  const m = { regions: [region('p', '01', ['a', 'b', 'c', 'x'], 'a')], transitions: list, externalEvents: ['pays', 'cancels'], initial: () => ({ p: 'a' }), observe: (c: any) => ({ screen: c.p }), invariants: [] };
  const buggy = (): Driver => {
    let s = 'a';
    return {
      async reset() { s = 'a'; },
      async apply(e) { if (e === 'pays' && s === 'a') s = 'b'; else if (e === 'cancels' && (s === 'a' || s === 'b')) s = 'x'; else if (e === '>confirms' && (s === 'b' || s === 'x')) s = 'c'; },
      async observe() { return { screen: s }; },
      async close() {}
    };
  };

  it('duplicates and prefixes of other scripts are skipped', () => {
    expect(uniqueScripts([['a'], ['a', 'b'], ['a', 'b'], ['c'], ['a', 'b', 'c']])).toEqual([['c'], ['a', 'b', 'c']]);
  });

  it('several drivers in parallel give the same first divergence and the same known list as one driver', async () => {
    const scripts = randomScripts(m, ['pays', 'cancels'], { runs: 200, depth: 6, seed: 4, unsolicited: { events: ['confirms'], probability: 0.3 } });
    const one = await conform(m, buggy(), scripts, c => m.observe(c), ['screen']);
    const many = await conform(m, [buggy(), buggy(), buggy(), buggy()], scripts, c => m.observe(c), ['screen']);
    expect(many).toEqual(one);
    const known = (d: Divergence) => d.code === 'c' && d.model === 'x';
    const k1: string[] = [], k4: string[] = [];
    const r1 = await conform(m, buggy(), scripts, c => m.observe(c), ['screen'], { known, onKnown: d => k1.push(d.script.join(' ')) });
    const r4 = await conform(m, [buggy(), buggy(), buggy()], scripts, c => m.observe(c), ['screen'], { known, onKnown: d => k4.push(d.script.join(' ')) });
    expect(r4).toEqual(r1);
    expect(k4).toEqual(k1);
  });

  it('a driver with runScript (one round trip) gives the same verdict, and an exception after a divergence does not hide it', async () => {
    const batched = (): Driver => {
      const d = buggy();
      return { ...d, async runScript(events) {
        await d.reset();
        const states = [];
        for (const e of events) { if (e === 'boom') return { states, error: 'driver: Error: boom' }; await d.apply(e); states.push(await d.observe()); }
        return { states };
      } };
    };
    const d = await conform(m, batched(), [['pays', 'cancels', '>confirms', 'boom']], c => m.observe(c), ['screen']);
    expect(d?.script).toEqual(['pays', 'cancels', '>confirms']);
    await expect(conform(m, batched(), [['pays', 'boom']], c => m.observe(c), ['screen'])).rejects.toThrow(/boom[\s\S]*script: pays → boom/);
  });

  it('coverage report: names the transitions the scripts never fired', () => {
    expect(scriptCoverage(m, randomScripts(m, ['pays', 'cancels'], { runs: 200, depth: 6, seed: 1 })).uncovered).toEqual([]);
    expect(scriptCoverage(m, randomScripts(m, ['pays'], { runs: 50, depth: 4, seed: 1 })).uncovered).toEqual(['01#3 p: a→x on cancels', '01#3 p: b→x on cancels']);
  });
});


describe('whole-script requests get a timeout per step', () => {
  it('a script whose steps are each fast but whose total exceeds one step timeout still runs', async () => {
    const { ProcessDriver } = await import('../src/conformance/driver');
    const { writeFileSync, mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'slow-'));
    writeFileSync(join(dir, 'slow.py'), [
      'import time', 'from machines_driver import Driver', 'd = Driver()', 's = {"n": 0}',
      '@d.on_reset', 'def r(): s["n"] = 0',
      '@d.on("tick")', 'def t():', '    time.sleep(0.15)', '    s["n"] += 1',
      '@d.on_observe', 'def o(): return {"n": s["n"]}', 'd.serve()'
    ].join('\n'));
    const drv = new ProcessDriver('python3', ['slow.py'], { cwd: dir, env: { PYTHONPATH: join(__dirname, '../python') }, timeoutMs: 400 });
    try {
      const r = await drv.runScript(['tick', 'tick', 'tick', 'tick']); // 0.6 s in total, 0.15 s per step
      expect(r.states.map(x => x.n)).toEqual(['1', '2', '3', '4']);
    } finally { await drv.close(); }
  });
});
