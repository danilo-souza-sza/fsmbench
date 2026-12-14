<div align="center">

<img src=".github/assets/logo.svg" alt="fsmbench logo: a chip whose die is a Karnaugh map, with a 2×2 group and a wrap-around group" width="200">

# fsmbench

**F**inite-**S**tate **M**achine test **bench** for software

**Your code has more states than you think. This proves which ones.**

Describe what each part of your software is allowed to be, in plain Markdown.<br>
A deterministic engine proves the code agrees — even when events arrive **late, twice, or never**.

![Inputs](https://img.shields.io/badge/inputs-TypeScript_·_Python-7C5CFA?style=flat-square)
![Supply](https://img.shields.io/badge/supply-Node_22+-7C5CFA?style=flat-square)
![Package](https://img.shields.io/badge/package-single_file,_0_deps-7C5CFA?style=flat-square)
![Lineage](https://img.shields.io/badge/lineage-FSM_·_Karnaugh_·_testbench-F5A524?style=flat-square)

**[Why](#why-state-machines) · [How it works](#how-it-works) · [Proof](#proof) · [When to use it](#when-to-use-it) · [Quick start](#quick-start) · [Reference](#reference)**

</div>

<sub>CHARACTERISTICS</sub>

<table>
<tr>
<td align="center" width="25%"><h3>3 of 3</h3>planted bugs found<br><sub>in the Python example, each by a different check</sub></td>
<td align="center" width="25%"><h3>300</h3>random event sequences<br><sub>run on the machine and on the real code, compared at every step</sub></td>
<td align="center" width="25%"><h3>1 file</h3>engine, no dependencies<br><sub>Node 22+; the Python driver uses the standard library only</sub></td>
<td align="center" width="25%"><h3>2 steps</h3>to start<br><sub>one install command, one sentence to your AI agent</sub></td>
</tr>
</table>

---

A daily data load: the job starts, a source delivers rows in batches, a failed attempt is retried. Every function is
short, reads fine, and the tests pass. fsmbench feeds the same events to a description of what *should* happen and to
the real code, and stops at the first step where they disagree:

<p align="center"><img src=".github/assets/divergence.svg" alt="Animated run: the load starts, then batch 2 is delivered twice; the machine ignores the repeat and keeps 10 rows, the code counts it twice and reaches 20; the run stops with divergence at step 3, rows model=10 code=20" width="760"></p>

The bug comes back as the **smallest sequence of events that reproduces it**: three steps, ready to paste into a
regression test.

## Why state machines?

Most serious bugs are not "wrong formula" bugs. They are **"nobody thought about this order of events"** bugs:

- the customer cancels while the payment confirmation is on its way, and gets charged anyway;
- a webhook is delivered twice and the account is credited twice;
- a job loses a message and the record sits in `loading` forever;
- two different situations show the **same screen**, so nobody can tell "paid" from "about to be refunded".

These bugs live *between* the lines of code, so reading the code rarely finds them. A state machine makes them
visible: every state an element can be in, every event that moves it, and what happens when an event shows up in a
state nobody expected.

```mermaid
stateDiagram-v2
    [*] --> open
    open --> paying: person pays (S)
    open --> cancelled: person cancels (S)
    paying --> cancelled: person cancels (S)
    paying --> paid: gateway confirms (A)
    cancelled --> refunded: confirmation arrives late (A)
    paid --> [*]
    refunded --> [*]
```

`S` happens in the same request. `A` arrives later, from someone else: a webhook, a queue, a job, a data source.
Every **A** arrow is where order, duplicates and loss matter. The `cancelled → refunded` arrow exists only because
someone asked *"what if the confirmation arrives after the cancel?"*

## How it works

You, or your AI agent, write the machines. The engine checks them: nothing is done until its command passes.

### Level 1: documentation that can't drift

For everything. One Markdown file per element (an order, a partition, a subscription) with its states, its numbered
transitions and the rules that must always hold:

```markdown
---
type: State Machine
title: Order
description: An order paid through a gateway that confirms the charge asynchronously.
x-fsmbench-code-states: [order.ts#OrderStatus]
---

# 01 — Order

| State       | Definition                                   | What the person sees          |
|-------------|----------------------------------------------|-------------------------------|
| `open`      | Order created                                | "awaiting payment"            |
| `paying`    | Charge requested, confirmation on its way    | "processing payment"          |
| `paid`      | Charge confirmed                             | "paid"                        |
| `cancelled` | Cancelled; the confirmation can still arrive | "cancelled"                   |
| `refunded`  | Confirmation arrived after the cancel        | "cancelled — amount refunded" |

| # | From → To                     | Trigger            | Channel | Source                        |
|---|-------------------------------|--------------------|---------|-------------------------------|
| 1 | `open` → `paying`             | person pays        | S       | `order.ts#Order.pay`          |
| 2 | `open`/`paying` → `cancelled` | person cancels     | S       | `order.ts#Order.cancel`       |
| 3 | `paying` → `paid`             | confirmation       | A       | `order.ts#Order.confirmation` |
| 4 | `cancelled` → `refunded`      | late confirmation  | A       | `order.ts#Order.confirmation` |

**I1:** a cancelled or refunded order is never charged.
```

Next to it, the **flows**: the journeys a person goes through, as paths over those transitions (`01#3` is transition
3 of machine 01), plus what must never happen:

```markdown
#### PURCHASE — Pay or give up without being charged for nothing
- **Path:** 01#1 → 01#3 · gave up before paying: 01#2 · gave up during payment: 01#1 → 01#2 → 01#4
- **Must never happen:** cancelled with a charge.
```

`check` ties both to the code and fails the build when they drift apart. Here the doc lost a state the code still
has, a flow points to a transition that doesn't exist, and a cited function was renamed:

```text
[states] 1 machines
  ✗ docs/states/01-order.md: missing from the States table: order.ts#OrderStatus → 'refunded'
[flows×machines] 1 flows; broken references: 1; transitions without a journey: 1
  ✗ 01#5 (in docs/flows/01-purchase.md:5)
  ✗ 01#4 (no **Path** line and not marked internal)
[citations] 6 file#symbol citations; broken: 1
  ✗ docs/states/01-order.md:19 order.ts#Order.charge → missing symbol: Order.charge
```

On every later change, `impact <base>` lists the machines and flows the diff touches and the citations it left stale,
so the docs are updated **in the same commit** as the code.

#### Cheap to read

The docs are written for an agent that pays for every line it reads, so nothing forces it to open a whole file:

```text
$ fsmbench row 01#4
| 4 | `cancelled` → `refunded` | confirmation after the cancellation | A | — | refunds the charge | `order.ts#Order.confirmation` | `order.test.ts › conformance` |

$ fsmbench node PURCHASE
(docs/flows/01-purchase.md)
#### PURCHASE — Pay or give up without being charged for nothing
- **Goal:** whoever pays gets the order; whoever cancels is not left charged.
- **Path:** 01#1 → 01#3 · gave up before paying: 01#2 · gave up during payment: 01#1 → 01#2 → 01#4
- **Must never happen:** cancelled with a charge.
```

`neighbors` answers "what else is linked to this?" before a change, following only the exact links the docs already
hold (ids and `file#symbol` citations, no similarity search), `--depth N` hops away:

```text
$ fsmbench neighbors order.ts#Order.confirmation
order.ts#Order.confirmation
  · 01#3  `paying` → `paid` · confirmation · A  ← cites order.ts#Order.confirmation
  · 01#4  `cancelled` → `refunded` · confirmation after the cancellation · A  ← cites order.ts#Order.confirmation
  flows 01#3: docs/flows/01-purchase.md › PURCHASE
  flows 01#4: docs/flows/01-purchase.md › PURCHASE
```

From a transition (`fsmbench neighbors 01#3`) it lists the transitions its row cites, the ones that cite it or share a
symbol with it in any machine, the flow nodes and the interaction or finding rows that mention it or cite the same code (an asynchronous channel is usually documented by its `file#symbol`, not by a transition id). A symbol cited by
more than 8 transitions is reported and not walked.

The map it walks, for a project with two machines (`01` order, `02` payment session). Nothing here is inferred:
every arrow is an id or a `file#symbol` citation someone wrote in the docs, and `check` fails when one goes stale.

```mermaid
flowchart LR
    subgraph M01["Machine 01 · order"]
        T013["01#3 paying → paid (A)"]
        T014["01#4 cancelled → refunded (A)"]
    end
    subgraph M02["Machine 02 · payment session"]
        T021["02#1 open → paid (A)"]
        T022["02#2 open → expired (A)"]
    end
    SYM(["order.ts#Order.confirmation"])
    HUB(["db.ts#save · cited by 14 transitions"])
    FLOW[/"Flow node PURCHASE"/]
    CH{{"Channel A1 · confirmation × cancellation"}}
    INV{{"Invariant I1 · never cancelled and charged"}}

    T013 -- cites --> SYM
    T014 -- cites --> SYM
    T021 -- cites --> SYM
    T022 -- "row cites 02#1" --> T021
    FLOW -- "Path: 01#3, 01#4" --> T013
    FLOW --> T014
    CH -- "transitions 01#3, 01#4, 02#1" --> T013
    CH -- "same code" --> SYM
    INV -- "channels" --> CH
    T013 -. "reported, not walked" .-> HUB
    T022 -.-> HUB
```

`fsmbench neighbors 01#3` starts at `01#3` and returns, one hop away: `01#4` and `02#1` (they share
`order.ts#Order.confirmation`, and `02#1` is in another machine), the flow node `PURCHASE`, and channel `A1`.
With `--depth 2` it also reaches `02#2`, whose row cites `02#1`. `db.ts#save` is listed as a hub and skipped: a
symbol every transition cites would link everything to everything.

`diagram` draws the same tables, so a picture never has to be kept in sync by hand. `fsmbench diagram 01` prints
machine `01` as a Mermaid state diagram, one arrow per transition;
`fsmbench diagram 01#3` prints that transition with the transitions linked to it in any machine, each inside its own
machine, the link written on a dotted line. Paste the output into any Markdown file: GitHub renders it.

```mermaid
flowchart LR
  subgraph M01["01 — Order"]
    m01s0(["paying"])
    m01s1(["paid"])
    m01s2(["cancelled"])
    m01s3(["refunded"])
    t01_3{{"01#35;3 · confirmation (A)"}}
    m01s0 --> t01_3
    t01_3 --> m01s1
    t01_4{{"01#35;4 · confirmation after the cancellation (A)"}}
    m01s2 --> t01_4
    t01_4 --> m01s3
  end
  t01_3 -. "order.ts#35;Order.confirmation" .- t01_4
  style t01_3 stroke-width:3px
```

- `impact` prints one summary line per touched transition (``01#4  `cancelled` → `refunded` · confirmation after the cancellation · A``); `row`
  and `node` then print just that machine row or flow node.
- Every folder has a generated `index.md` (title and one-sentence description of each file), so the agent picks the
  file before opening it. See [OKF](#okf).
- A machine describes the **current** behavior. A fixed defect moves to `docs/states/resolved/`, a fixed finding to
  `docs/flows/resolved/FINDINGS.md`; `check` does not follow citations there.
- A file that grows past ~30 KB and mixes independent subjects becomes an index plus parts, keeping its ids:
  `INTERACTIONS.md` → `interactions/` (order analysis per domain), the reduction record → `formal/reduction/`. A
  machine is never split: the element is the unit.

### Level 2: proof

Only where events arrive asynchronously or money moves. The machine becomes a small executable model, plus a function
that reads your code's state in the machine's terms; `scaffold-formal` writes the skeleton of both from the machine
table. Then three checks run:

| Check | What it does | What it finds |
|---|---|---|
| **Model checking** | Tries every order of events, including late, repeated and lost deliveries | The shortest sequence that breaks a rule (`I1`, `I2`…) |
| **Reduction** | Groups the states a person can't tell apart on screen | **"Same screen, different truth"**: two situations that look identical but aren't |
| **Conformance** | Runs the same random event sequences on the model and on your real code | The first step where the code does something the machine doesn't allow |

## Proof

Each example ships with its bug left in and runs with `node conformance.ts`, nothing to install. The outputs below
are copied from real runs. All examples live in `skill/state-machines/examples/`.

**Data load in Python** (`load-python`): three bugs, each found by a different check.

| Bug | Found by |
|---|---|
| A batch counted twice: redelivered, or a late batch from the previous attempt arriving during the retry | **Conformance** (the animation above) |
| A lost batch leaves the partition stuck in `loading` forever | **Model checking**, with message loss |
| A load that fails halfway keeps partial rows, but the operator only sees "failed" | **Reduction**: same screen, different truth |

A divergence or a broken rule comes as one line of text, which is what an agent needs. For a person, `replay` runs
the same script again and `replayHtml` writes it as one HTML file (no server, no dependency). The run is drawn as a
timing diagram, the way a test bench shows signals: one column per step, one lane per machine region that changes, a
line per message from the step that asked for it to the step that delivered it, and what the person sees. What is
wrong is in red and written on top: the step where model and code differ, a message that never arrives, a delivery
nobody was waiting for.

```ts
const d = await conform(model, driver, scripts, abstract, ['state', 'rows']);
const labels = { 'source.batch.2': 'Batch 2 arrives', batch_2: 'Batch 2 received?', rows: 'Rows in the table', '*=YES': 'yes' };
if (d) writeFileSync('divergence.html', replayHtml('Load: repeated batch', await replay(model, d.script, abstract, driver), { labels }));
```

<p align="center"><img src=".github/assets/replay.gif" alt="Replay page stepped from the start to step 3 on a timing diagram: the job starts and the partition lane goes from pending to loading; batch 2 arrives and the rows field shows 10; batch 2 is delivered a second time, marked nobody was waiting, and the rows cell turns red with model 10 and code 20. A red box on top says what is wrong" width="760"></p>

A model's names are short codes (`batch_2`, `rx_d1=PAYER`); `labels` gives the page plain words for a region, an
event, a field or one of their values, and the model's own name stays in the tooltip.

It is a replay of a recorded run, not a live view: a conformance run is thousands of scripts in milliseconds. A
model-checking trace works too (`replay(model, violation.trace, abstract)`), without the code column.

**Daily revenue in SQL** (`data-sql`): orders placed just before midnight land on the wrong day, because the query
groups by the UTC day instead of the local business day.

```text
conformance (shipped SQL): divergence at step 3 (scheduler.runs): revenue model=223.45 code=0.00
conformance (fixed SQL (models/daily_revenue_fixed.sql)): code = model in 300 scripts
```

**dbt + Airflow** (`data-dbt-airflow`): a model built from the DAG settings shows that with `catchup=False`, one
scheduler outage leaves a day **provisional forever** (rule I2: *an old enough day is final*).

```text
model checking (as configured): I2 broken
model checking (with catchup=True): no violation
```

**Order in TypeScript** (`order`): the machine shown above, with its flow, model, reduction and conformance.

The method was extracted from a production application, where it found real bugs in billing (Stripe), trash, e-mails
and saving that careful review had not seen.

## When to use it

| | |
|---|---|
| **Level 2 pays off** | Anything that talks to an asynchronous system: payments, webhooks, queues, data sources that redeliver, jobs with retry, deadlines. This is where the method found bugs that reading did not. |
| **Level 1 is enough** | Local logic and short transactions: the machine, the flow, `check`, and one test per transition. On a 51-line feature, level 2 cost 4–7× the code and found nothing those tests didn't. |
| **Not worth it** | Screens without meaningful state, texts, layout. |

## Quick start

Requires Node 22+ (and Python 3 if the code under test is Python). From your project root:

**1. Install**

```bash
npx github:danilo-souza-sza/fsmbench install-skill --project
```

It asks which agent you use (Claude, AGENTS.md agents, Gemini) and sets everything up for it.

**2. Open your agent in the project (a new session) and paste**

```text
Adopt the state-machines method in this project.
```

The agent lists the elements and domains, asks for your approval, and creates `docs/states` and `docs/flows`. To
start smaller, ask for one journey: `Document the state machine of the order` (or the upload, the daily load…).

From then on the agent applies the method by itself: for journeys (purchase, sign-up, upload, webhook, queue, data
load), for race, ordering and duplicate bugs, and for data work (Airflow and dbt runs, backfills, late or duplicated
source data, partition freshness, the ML model lifecycle).

<details>
<summary>Options, and using the engine without an agent</summary>

- `--for claude`, `--for claude,agents`, `--for none`: answer the agent question up front (for scripts).
- Without `--project`: installs only to `~/.claude/skills/state-machines`, not to the project's `.agents/skills`.
- The engine is one file with no dependencies. Run it yourself, or add `check` to your tests and commit hook:

```bash
SM="node .agents/skills/state-machines/scripts/fsmbench.mjs"

$SM init                                      # creates docs/states and docs/flows from templates (never overwrites)
$SM scaffold src/order.ts#OrderStatus order   # docs/states/01-order.md with the states of your type
$SM check                                     # exits 1 on problems
$SM impact origin/main                        # before a PR: what changed, what went stale
$SM row 01#4                                  # just that machine row
$SM node PURCHASE                             # just that flow node
$SM index                                     # regenerates every index.md (OKF)
```

</details>

## Born in digital design

A sequential circuit is never built straight from intuition: you draw the state diagram, write the state table,
**merge equivalent states**, minimize the logic with a **Karnaugh map**, and **simulate it against a testbench**
before it goes to silicon, because a chip can't be patched later. Software skips almost all of that, and pays for it
exactly where hardware engineers learned to be careful: inputs that arrive asynchronously, and states that look the
same from the outside but aren't.

| In digital design | In fsmbench |
|---|---|
| State diagram and state table | The machine file, checked against the code's type |
| Clocked vs. asynchronous inputs | Channels **S** (same request) and **A** (webhook, queue, job, data source) |
| Moore outputs, one per state | The "What the person sees" column: the screen is the output |
| State minimization and Karnaugh groups | Reduction: merge states, and drop parts of the state, that never change what the person sees |
| Races on asynchronous inputs | Model checking with out-of-order, repeated and lost deliveries |
| Testbench: same stimulus on the reference and the design | Conformance: same events on the model and the code |

The difference: in software the "circuit" is code you already wrote. So instead of building it from the table,
fsmbench **checks the existing code against the table**, on every commit.

## Reference

<sub>PINOUT</sub>

| Pin | Command | What it does |
|---|---|---|
| 1 | `install-skill [--project] [--for …]` | Installs the agent skill and adds the rules to the chosen agent's file |
| 2 | `init [--data]` | Creates `docs/states` and `docs/flows` from the templates, with their `index.md` files; `--data` adds data machines (partition, run, backfill, source, dashboard, model version) |
| 3 | `scaffold file#Type [name]` | Machine skeleton with the states of a TS union or Python `Enum`/`Literal` |
| 4 | `scaffold-formal docs/states/NN-name.md [--py]` | Model + conformance (+ Python driver) skeleton from the machine table |
| 5 | `check` | Code states listed in the machines; flows point to real transitions; every transition is in some flow; `file#symbol` citations exist; OKF frontmatter and indexes (once opted in) |
| 6 | `impact [base]` | Which machines and flows a change touches (one summary line per transition), and which citations it left stale |
| 7 | `reduce [domain…]` | Runs the reduction on the models listed in `reduceModule` |
| 8 | `row NN#id…` · `node ID…` | Prints only those machine rows or flow nodes, so an agent reads one row or node instead of the whole file |
| 9 | `neighbors NN#id\|file#symbol… [--depth N]` | What the docs link to a transition or symbol: transitions in any machine, flow nodes, interaction and finding rows |
| 10 | `diagram NN` · `diagram NN#id` | Mermaid drawing from the Transitions tables: the whole machine, or one transition with its neighbors in other machines |
| 11 | `index` | Regenerates the `index.md` listing of every docs folder (OKF v0.3) |

### OKF

The docs folder is an [Open Knowledge Format](https://github.com/open-knowledge-format/open-knowledge-format) v0.3
bundle, so any OKF-aware agent or tool can browse it without knowing fsmbench. Every document starts with YAML
frontmatter — `type` (`State Machine`, `Flow`, `Interaction Analysis`, `Reduction Log`, `Findings`, `Archive`,
`Reference`), `title`, `description` — and a machine keeps its engine metadata there too (`x-fsmbench-code-states`,
`x-fsmbench-internal-transitions`, `x-fsmbench-domain`). `index` writes an `index.md` per folder, grouped by type; the
root one carries `okf_version: "0.3"`, which is what turns on the `[okf]` section of `check` (missing frontmatter,
stale index). Projects that still use the `<!-- code-states: … -->` comments keep working unchanged; the migration
steps are in `skill/state-machines/references/okf.md`.

<details>
<summary>Repository map</summary>

| Piece | Where |
|---|---|
| Agent skill: the method step by step, the engine bundled into one file, templates, examples | `skill/state-machines/` |
| Doc templates: machines, interactions between machines, flows, findings, reduction record | `templates/docs/`, `templates/data/` |
| Rules for AI agents | `templates/AGENT-RULES.md` |
| Checks: code states, flows ↔ transitions, citations (TS, Python, SQL, YAML, JSON, DAGs) | `src/checks/` |
| OKF: frontmatter reader, `index.md` generator and check | `src/okf.ts` |
| Model: state machines with parallel and nested regions, S/A channels, rules | `src/formal/types.ts`, `build.ts` |
| Model checking (breadth-first, shortest counterexample per rule) | `src/formal/explore.ts` |
| Reduction (bisimulation) | `src/formal/bisim.ts`, `reduce.ts` |
| Conformance (random sequences with reordering, duplicates and loss; shrinks the failing one) | `src/conformance/driver.ts` |
| Python driver (JSON lines over stdin/stdout; boundary data: midnights, DST, edge amounts) | `python/machines_driver/` |
| The order and load examples again, as the project's own tests | `examples/ts-order`, `examples/py-load` |

</details>

### Known limits

- The reduction looks at moments with **no message in flight** and assumes the receiver ignores duplicates. To see
  states "in the middle", model the deliveries as outside events (see `examples/py-load`). Duplicates and loss are
  still covered by model checking and conformance.
- A whole application rarely fits in one reduction: work in slices.
- Conformance is only as good as the function that reads your code's state.
- The frontmatter reader is a small subset of YAML (flat keys, scalars, inline and block lists), enough for the keys
  the engine uses. The guard against `INDEX.md` colliding with the generated `index.md` on case-insensitive disks
  (macOS, Windows) was only tested on Linux.
- It checks states and the order of events, not values: train/serve skew, data leakage, drift thresholds and model
  quality need their own tests (see `skill/state-machines/references/data/ml-and-out-of-scope.md`).

### Development

```bash
npm install
npm run test:all   # types + skill build + TS tests (incl. a golden test against the original project) + Python driver tests
```
