# state-machines

Kit to keep the **elements, states, machines and flows** of an application (or of a data flow) **verifiable**, and
to prove with formal methods that the code does what the machines say. Extracted from a production application, where it found
real defects in billing (Stripe), trash, e-mails and saving that review by reading had not seen.

Engine in **TypeScript**; the code under test can be **TypeScript or Python**.

## What's in it

| Piece | What it does | Where |
|---|---|---|
| Documentation format | machines (`NN-element.md`), interactions (4 orders + "B without A" for each asynchronous channel), flows that point to `NN#id` transitions, findings and the reduction record | `templates/docs/` (`machines init` copies it) |
| Checkers | code states (TS union, Python `Enum`/`Literal`) present in the machine; flow → existing transition; transition → some journey; `file#symbol` citations (TS and Python) | `src/checks/`, `machines check` |
| Impact | what a change touches (machines, flows) and what it left stale (cited symbol or test that disappeared) | `machines impact <base>` |
| Formal model | Statechart with orthogonal and hierarchical regions, S/A channels, invariants | `src/formal/types.ts`, `build.ts` |
| Model checking | breadth-first search with out-of-order, repeated and lost deliveries; shortest counterexample per invariant | `src/formal/explore.ts` |
| Reduction by bisimulation | states the person never tells apart (merges), irrelevant regions, "same screen, different truth" | `src/formal/bisim.ts`, `reduce.ts`, `machines reduce` |
| Conformance | the same script applied to the model and to the real code, comparing the state at each step; random scripts with out-of-order queue, duplication and loss | `src/conformance/driver.ts` |
| Python driver | the Python code is driven by line-by-line JSON (`reset`, `apply`, `observe`); no dependencies | `python/machines_driver/` |
| Rules for AI | the cycle design → reduce → code from the machine → update in the same commit | `templates/AGENT-RULES.md` |
| Data profile | pipelines, analytics and ML: citations to `.sql`/`.yml`/`.json`/DAG files, boundary data (`machines_driver.data`: local-midnight, UTC-midnight and DST instants with the expected day; edge amounts), machine templates (`init --data`), guidance (time as a region, source contract as a guard, metric as the screen, where the SQL runs, what the method does not cover) | `src/checks/symbols.ts`, `python/machines_driver/data.py`, `templates/data/`, `skill/state-machines/references/data/` |

## How to use it in a project

1. `machines.config.json` at the root (documentation paths and, optionally, `reduceModule`).
2. `npx tsx <kit>/src/cli.ts init` creates `docs/states` and `docs/flows` from the templates.
3. One machine per element with `<!-- code-states: file#Type -->`; flows with **Path** in `NN#id`.
4. `machines check` in the tests and in the commit hook; `machines impact origin/main` before opening a PR.
5. Copy `templates/AGENT-RULES.md` into the agent's instructions.
6. In the domains where it pays off (below), write the model (`src/formal/build.ts` helps), export `domains` in the `reduceModule` and write the conformance (in-process driver for TS; `machines_driver` for Python).

## When to formalize

- **Pays off a lot:** external system with out-of-order asynchronous events (payments, webhooks, queues, data sources that redeliver, jobs with retry). This is where the method found defects that reading did not.
- **Pays off as a regression net:** local logic or short transactions; the method confirms what is known and keeps it from coming back.
- **Does not pay off:** screens without relevant state, texts, layout.

## Known limits

- The reduction works on points **with no message in flight** and treats pending messages as a set (it assumes a consumer that deduplicates). To see states "in the middle" (failure between batches), the slice turns the deliveries into external events (see `examples/py-load`). Duplication and loss are covered by the explorer and by conformance.
- The whole model rarely fits in the reduction: work in slices.
- Conformance is only as good as the function that translates the code to the model.

## Examples

- `examples/py-load`: daily partition load in **Python**, asynchronous batches, failure and retry. The method finds three things: batch counted twice (conformance; including via the late batch from the previous attempt), load stuck when a batch is lost (model checking) and a partition with partial rows that only shows "failed" (reduction).
- `examples/ts-order`: order with asynchronous payment confirmation in **TypeScript**, driver in the same process.
- In the skill, `examples/data-sql` (Python + SQL on sqlite, boundary data finds UTC-day bucketing) and `examples/data-dbt-airflow` (schedule model built from the DAG settings finds `catchup=False`; dbt models on sqlite).

## Tests

`npm run test:all` = types + TS tests (includes the **golden test**: the engine gives the same numbers as the original project on two copied models) + Python tests of the driver.
