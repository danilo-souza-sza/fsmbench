<div align="center">

<img src=".github/assets/logo.svg" alt="state-machines logo: a chip whose die is a Karnaugh map, with a 2×2 group and a wrap-around group" width="200">

# fsmbench

**F**inite-**S**tate **M**achine test **bench** for software

**Your code has more states than you think. This proves which ones.**

Write down what each part of your software is allowed to be — as plain Markdown —<br>
then let a deterministic engine prove the code agrees, including when events arrive **late, twice, or never**.

![Inputs](https://img.shields.io/badge/inputs-TypeScript_·_Python-7C5CFA?style=flat-square)
![Supply](https://img.shields.io/badge/supply-Node_22+-7C5CFA?style=flat-square)
![Package](https://img.shields.io/badge/package-single_file,_0_deps-7C5CFA?style=flat-square)
![Lineage](https://img.shields.io/badge/lineage-FSM_·_Karnaugh_·_testbench-F5A524?style=flat-square)

**[Why](#why-state-machines) · [How it works](#how-it-works) · [Proof](#proof) · [Born in digital design](#born-in-digital-design) · [When to use it](#when-to-use-it) · [Quick start](#quick-start)**

</div>

<sub>CHARACTERISTICS</sub>

<table>
<tr>
<td align="center" width="25%"><h3>3 of 3</h3>planted bugs found<br><sub>in the Python example, each by a different check</sub></td>
<td align="center" width="25%"><h3>300</h3>random event sequences<br><sub>run on both the machine and the real code, compared at every step</sub></td>
<td align="center" width="25%"><h3>1 file</h3>engine, no dependencies<br><sub>Node 22+; the Python driver uses the standard library only</sub></td>
<td align="center" width="25%"><h3>4–7×</h3>extra code on a small feature<br><sub>what the full method cost where it found nothing new — so it's only for async work and money</sub></td>
</tr>
</table>

---

A daily data load: the job starts, a source delivers rows in batches, a failed attempt is retried. Every function is
short, reads fine, and the tests pass. The engine feeds the same events to a description of what *should* happen and
to the real code, and stops at the first step where they disagree:

<p align="center"><img src=".github/assets/divergence.svg" alt="Animated run: the load starts, then batch 2 is delivered twice; the machine ignores the repeat and keeps 10 rows, the code counts it twice and reaches 20; the run stops with divergence at step 3, rows model=10 code=20" width="760"></p>

The bug comes back as the **smallest sequence of events that reproduces it** — three steps, ready to paste into a
regression test. The same search found a second cause on its own: a late batch from the *previous* attempt arriving
during the retry.

## Why state machines?

Most serious bugs are not "wrong formula" bugs. They are **"nobody thought about this order of events"** bugs:

- the customer cancels while the payment confirmation is still on its way — and gets charged anyway;
- a webhook is delivered twice and the account is credited twice;
- a job loses a message and the record sits in `loading` forever;
- two different situations show the person the **same screen**, so they can't tell "paid" from "about to be refunded".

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

`S` = happens in the same request. `A` = arrives later, from someone else (webhook, queue, job, another device, a data
source). Every **A** arrow is where order, duplicates and loss matter. The `cancelled → refunded` arrow exists only
because someone asked *"what if the confirmation arrives after the cancel?"*

## How it works

You — or your AI agent — write the machines. The engine checks them, with no opinion of its own: nothing is done
until its command passes. There are two levels.

**Level 1 — documentation that can't drift (always).** One Markdown file per element (order, partition,
subscription…): its states, its transitions, and the rules that must always hold.

```markdown
# 01 — Order
<!-- code-states: order.ts#OrderStatus -->

| State       | Definition                                   | What the person sees          |
|-------------|----------------------------------------------|-------------------------------|
| `open`      | Order created                                | "awaiting payment"            |
| `paying`    | Charge requested, confirmation on its way    | "processing payment"          |
| `paid`      | Charge confirmed                             | "paid"                        |
| `cancelled` | Cancelled; the confirmation can still arrive | "cancelled"                   |
| `refunded`  | Confirmation arrived after the cancel        | "cancelled — amount refunded" |

| # | From → To                 | Trigger      | Channel | Effect              | Source                        |
|---|---------------------------|--------------|---------|---------------------|-------------------------------|
| 3 | `paying` → `paid`         | confirmation | A       | charged             | `order.ts#Order.confirmation` |
| 4 | `cancelled` → `refunded`  | late confirm | A       | refunds the charge  | `order.ts#Order.confirmation` |

**I1:** a cancelled or refunded order is never charged.
```

Next to it, **flows**: the journeys a person goes through, written as paths through those transitions
(`01#1 → 01#3`), plus what must never happen. Then `check` ties both to the code, and fails the build when they drift
apart — a state in the code that the machine doesn't list, a flow that points to a transition that doesn't exist, a
cited function that was renamed:

```text
$ fsmbench check
[states] 1 machines
  ✗ docs/states/01-order.md: missing from the States table: src/order.ts#OrderStatus → 'refunded'
[flows×machines] 0 flows; broken references: 0; transitions without a journey: 0
[citations] 1 file#symbol citations; broken: 0
```

**Level 2 — proof (only where events arrive asynchronously, or money moves).** You turn the machine into a small
executable model, plus a function that reads your code's state in the machine's terms. `scaffold-formal` writes the
skeleton of both from the machine table. Then three checks run:

| Check | What it does | What it finds |
|---|---|---|
| **Model checking** | Tries every order of events, including late, repeated and lost deliveries | The shortest sequence that breaks a rule (`I1`, `I2`…) |
| **Reduction** | Groups states the person can't tell apart on screen | **"Same screen, different truth"**: two situations that look identical but aren't |
| **Conformance** | Runs the same random event sequences on the model and on your real code | The first step where the code does something the machine doesn't allow |

```
   DECIDE         MACHINES        FLOWS           MODEL           REDUCE          CONFORM
 ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
 │ async   │    │ states, │    │ journeys│    │ every   │    │ same    │    │ model = │
 │ or      │──▶ │ events, │──▶ │ and     │──▶ │ order,  │──▶ │ screen, │──▶ │ code at │
 │ money?  │    │ rules   │    │ "never" │    │ dup,loss│    │ diff.   │    │ every   │
 └─────────┘    └─────────┘    └─────────┘    └─────────┘    │ truth?  │    │ step    │
                 └───────── level 1 ──────────┘              └─────────┘    └─────────┘
                 └──────────────────────────── level 2 ──────────────────────────────┘
```

On every change after that, `impact <base>` lists which machines and flows the diff touches and which citations it
left stale, so the docs are updated **in the same commit** as the code.

## Proof

Each example ships with its bug left in and runs with `node conformance.ts` — nothing to install. Output copied from
real runs.

**Data load in Python** (`skill/state-machines/examples/load-python`) — three bugs, each found by a different check:

| Bug | Found by |
|---|---|
| A batch counted twice — redelivered, **or** a late batch from the previous attempt during the retry | **conformance** (the animation above) |
| A lost batch leaves the partition stuck in `loading` forever | **model checking**, with message loss |
| A load that fails halfway keeps partial rows, but the operator only sees "failed" | **reduction**: same screen, different truth |

**Daily revenue in SQL** (`skill/state-machines/examples/data-sql`) — orders placed just before midnight land on the
wrong day, because the query groups by the UTC day instead of the local business day:

```text
conformance (shipped SQL): divergence at step 3 (scheduler.runs): revenue model=223.45 code=0.00
conformance (fixed SQL (models/daily_revenue_fixed.sql)): code = model in 300 scripts
```

**dbt + Airflow** (`skill/state-machines/examples/data-dbt-airflow`) — a model built from the DAG settings shows that
with `catchup=False`, one scheduler outage leaves a day **provisional forever** (rule I2: *an old enough day is final*):

```text
model checking (as configured): I2 broken
model checking (with catchup=True): no violation
```

The method was extracted from a production application, where it found real bugs in billing (Stripe), trash, e-mails
and saving that careful review had not seen.

## Born in digital design

The idea comes from electronics. A sequential circuit is never built straight from intuition: you draw the state
diagram, write the state table, **merge equivalent states**, minimize the logic with a **Karnaugh map**, and
**simulate it against a testbench** before it goes to silicon — because a chip can't be patched later.

Software skips almost all of that, and pays for it exactly where hardware engineers learned to be careful: inputs that
arrive asynchronously, and states that look the same from the outside but aren't.

| In digital design | In this kit |
|---|---|
| State diagram and state table | The machine file, checked against the code's type |
| Clocked vs. asynchronous inputs | Channels **S** (same request) and **A** (webhook, queue, job, data source) |
| Moore outputs, one per state | The "What the person sees" column: the screen is the output |
| State minimization: merge equivalent states | Reduction: merge states the person can never tell apart |
| Karnaugh group: a variable that doesn't matter drops out | Reduction drops parts of the state that never change what the person sees |
| Races on asynchronous inputs | Model checking with out-of-order, repeated and lost deliveries |
| Testbench: same stimulus on the reference and the design | Conformance: same events on the model and the code |

The difference: in software the "circuit" is code you already wrote. So instead of building it from the table, the
kit **checks the existing code against the table** — on every commit.

## When to use it

| | |
|---|---|
| **Level 2 pays off a lot** | Anything that talks to an asynchronous system: payments, webhooks, queues, data sources that redeliver, jobs with retry, deadlines. This is where the method found bugs that reading did not. |
| **Level 1 is enough** | Local logic and short transactions: the machine, the flow, `check`, and one test per transition. On a 51-line feature, level 2 cost 4–7× the code and found nothing those tests didn't. |
| **Not worth it** | Screens without meaningful state, texts, layout. |

## Quick start

Requires Node 22+ (and Python 3 if the code under test is Python). The engine is one file — run it from your project
root, nothing to install:

```bash
SM="node /path/to/this-repo/skill/state-machines/scripts/fsmbench.mjs"

echo '{}' > machines.config.json              # defaults: docs/, docs/states, docs/flows
$SM init                                      # creates docs/states and docs/flows from templates (never overwrites)
$SM scaffold src/order.ts#OrderStatus order   # docs/states/01-order.md with the states of your type
$SM check                                     # exits 1 on problems: add it to your tests and commit hook
$SM impact origin/main                        # before a PR: what changed, what went stale
```

Then copy `templates/AGENT-RULES.md` into your agent instructions (AGENTS.md / CLAUDE.md), so the agent updates the
machine and the flow in the same commit as the code.

### As an AI agent skill

`skill/state-machines` packages everything — the method step by step with a pass/fail command at the end of each step,
the engine, the Python driver, templates and the runnable examples:

Three steps, copy and paste, from your project root:

```bash
# 1. install the skill (your user folder + this project)
npx github:danilo-souza-sza/fsmbench install-skill --project

# 2. give the agent the rules (use AGENTS.md or GEMINI.md instead if that is your agent's file)
cat .agents/skills/state-machines/templates/AGENT-RULES.md >> CLAUDE.md
```

3\. Open your agent in the project (a new session) and paste:

```text
Adopt the state-machines method in this project.
```

It lists the elements and domains, asks for your approval, and creates `docs/states` and `docs/flows`. To start
smaller, ask for one journey instead: `Document the state machine of <the order, the upload, the daily load…>`.

Optional, once machines exist — add the check to your tests or commit hook:

```bash
node .agents/skills/state-machines/scripts/fsmbench.mjs check
```

Without `--project` the skill goes only to `~/.claude/skills/state-machines` (use that path in step 2). No clone
needed; from a clone, `cp -r skill/state-machines ~/.claude/skills/` does the same.

The agent picks it up for journeys (purchase, sign-up, upload, webhook, queue, data load), for race, ordering and
duplicate bugs, and for data work: Airflow and dbt runs, backfills, late or duplicated source data, partition
freshness, the ML model lifecycle.

## Reference

<sub>PINOUT</sub>

| Pin | Command | What it does |
|---|---|---|
| 1 | `init [--data]` | Creates `docs/states` and `docs/flows` from the templates; `--data` adds data machines (partition, run, backfill, source, dashboard, model version) |
| 2 | `scaffold file#Type [name]` | Machine skeleton with the states of a TS union or Python `Enum`/`Literal` |
| 3 | `scaffold-formal docs/states/NN-name.md [--py]` | Model + conformance (+ Python driver) skeleton from the machine table |
| 4 | `check` | Code states listed in the machines; flows point to real transitions; every transition is in some flow; `file#symbol` citations exist |
| 5 | `impact [base]` | Which machines and flows a change touches, and which citations it left stale |
| 6 | `reduce [domain…]` | Runs the reduction on the models listed in `reduceModule` |

| Piece | Where |
|---|---|
| Doc templates: machines, interactions between machines, flows, findings, reduction record | `templates/docs/`, `templates/data/` |
| Checks: code states (TS unions, Python `Enum`/`Literal`), flows ↔ transitions, citations (TS, Python, SQL, YAML, JSON, DAGs) | `src/checks/` |
| Model: state machines with parallel and nested regions, S/A channels, rules | `src/formal/types.ts`, `build.ts` |
| Model checking (breadth-first, shortest counterexample per rule) | `src/formal/explore.ts` |
| Reduction (bisimulation) | `src/formal/bisim.ts`, `reduce.ts` |
| Conformance (random sequences with reordering, duplicates and loss; shrinks the failing one) | `src/conformance/driver.ts` |
| Python driver (JSON lines over stdin/stdout; boundary data: midnights, DST, edge amounts) | `python/machines_driver/` |
| Rules for AI agents | `templates/AGENT-RULES.md` |
| Agent skill (all of the above, engine bundled into one file) | `skill/state-machines/` |

| Example | Language | What it shows |
|---|---|---|
| `skill/state-machines/examples/order` | TypeScript | Order with asynchronous payment confirmation |
| `skill/state-machines/examples/load-python` | Python | Data load with batches, failure and retry — three bugs |
| `skill/state-machines/examples/data-sql` | Python + SQL (sqlite) | UTC-day vs. local-day grouping |
| `skill/state-machines/examples/data-dbt-airflow` | dbt + Airflow | `catchup=False` leaves a day provisional forever |
| `examples/ts-order`, `examples/py-load` | TS, Python | The same order and load, as the kit's own tests |

### Known limits

- The reduction looks at moments with **no message in flight** and assumes the receiver ignores duplicates. To see
  states "in the middle", model the deliveries as outside events (see `examples/py-load`). Duplicates and loss are
  still covered by model checking and conformance.
- A whole application rarely fits in one reduction: work in slices.
- Conformance is only as good as the function that reads your code's state.
- It checks states and the order of events, not values: train/serve skew, data leakage, drift thresholds and model
  quality need their own tests (see `skill/state-machines/references/data/ml-and-out-of-scope.md`).

### Development

```bash
npm install
npm run test:all   # types + skill build + TS tests (incl. a golden test against the original project) + Python driver tests
```
