---
name: state-machines
description: Document and verify the elements, states, state machines and flows of an application or data flow (TypeScript or Python), and prove with formal methods (model checking, reduction by bisimulation, conformance) that the code does what the machines say. Use when adopting the method in a project, when creating or changing behavior that touches a journey (purchase, sign-up, upload, job, data load, webhook, queue), when fixing a race/ordering/duplication defect, or when asked for "state machine", "flow", "reduction", "bisimulation", "conformance", "model checking". Also for data pipelines, analytics and ML: scheduler/DAG runs, Airflow, dbt models, backfill, catch-up, late or duplicated source data, partition freshness ("final"/"provisional"), dashboards, and the ML model lifecycle (training callbacks, evaluation gate, model registry, promotion, drift alert, rollback).
---

# State machines, flows and formal methods

The method has two parts. **You (AI)** write and interpret: machines, flows, formal model, verdicts, fixes.
**The engine** checks without opinion: everything you claim must pass a deterministic command of this skill.
Never declare a phase done without its exit gate passing.

## The engine (scripts of this skill, no dependencies, Node 22+)

```bash
SM="node <skill-folder>/scripts/fsmbench.mjs"   # e.g.: ~/.claude/skills/state-machines or .agents/skills/state-machines
$SM init                          # creates docs/states and docs/flows, or fills in what is missing (never overwrites)
$SM init --data                   # also adds the data machine templates (partition, run, backfill, source, dashboard, model version)
$SM scaffold file#Type name       # machine skeleton with the states of the TS type or of the Python Enum/Literal
$SM scaffold-formal docs/states/NN-name.md [--py]   # model + conformance (+ Python driver) skeleton from the machine table
$SM check                         # code states in the machines, flows × transitions, file#symbol citations, OKF frontmatter and indexes
$SM index                         # regenerates the index.md of every docs folder (run after adding, renaming or retitling a doc)
$SM impact <base>                 # what the change touches (one summary line per transition) and what it left stale
$SM row 01#3 02#1                 # prints only those machine rows: read the row, not the whole machine
$SM node LOAD.DAILY                # prints only that flow node (and lists its sub-nodes)
$SM neighbors 01#3 [--depth 2]    # what the docs link to that transition (or to a file#symbol): transitions, flows, mentions
$SM diagram 01 | 01#3             # Mermaid from the Transitions tables: the machine, or one transition with its neighbors in other machines
$SM reduce [domain]               # reduction by bisimulation of the domains in `reduceModule`
$SM install-skill [--project] [--for claude,agents,gemini|none]   # copies the skill to ~/.claude/skills (and the project's .agents/skills); adds the rules to the chosen agent file
$SM version
```
`check` and `impact` exit with code 1 when they find a problem (they work as an automatic gate).

API for models and conformance: `scripts/lib/index.mjs` (types in `index.d.mts`). Python driver: `scripts/python/machines_driver` (standard library only; put the `scripts/python` folder on the `PYTHONPATH`).
Project configuration: `machines.config.json` at the root (`docs`, `machines`, `flows`, `flowFilePattern`, `skipDocs`, `reduceModule`).

**The docs are an OKF v0.3 bundle** (`references/okf.md`). Every doc starts with frontmatter: `type` (`State Machine`,
`Flow`, `Interaction Analysis`, `Reduction Log`, `Findings`, `Archive`, `Reference`), `title`, `description`; a machine
also carries `x-fsmbench-code-states` and `x-fsmbench-internal-transitions`. `index.md` is generated in every folder.
To find something: `docs/index.md` → the folder's `index.md` → the file → `$SM row` / `$SM node`, not the whole file.

## Step 0: choose the depth (before anything else)

Ask: **does this element talk to an asynchronous external system, or depend on time?** (payment or webhook, queue,
scheduler or job, data that arrives late or twice, training callback, deadline) — or does it move money?

- **No → light path:** phase 1 (the machine, including the "nothing happens" rows), phase 2 (the flow; the order
  table only for requests that can arrive together or twice — double click, two tabs), phase 4 by hand, `$SM check`,
  plus one unit test per transition and one concurrency test per "arrives twice". **Skip phases 3 and 5.**
  Measured on a 51-line feature: the full path took 4–7× the code size and found nothing those tests didn't.
- **Yes → full path:** all phases. Start phase 3 from `$SM scaffold-formal` (it writes the model, conformance and
  driver skeleton from the machine table) instead of writing them by hand.
- **Unsure** (an awaited local store, concurrent requests in one process): light path plus the concurrency test;
  move to the full path if that test is hard to write.

## Phases (read the phase's guide when it starts)

| Phase | When | Guide | Exit gate |
|---|---|---|---|
| 0. Adoption | project with no machines yet (if it already has them, just run `$SM init` to fill in the support files) | `references/0-adoption.md` | inventory of elements and domains approved by the person (nobody to approve: inventory as an open question in FINDINGS, see rule 3); `$SM init` |
| 1. Machines | new element or element without a machine | `references/1-machines.md` | `$SM check` with no missing state and no broken citation ("transitions without a journey" only reaches zero in phase 2) |
| 2. Flows and interactions | new journey or asynchronous channel | `references/2-flows-and-interactions.md` | `$SM check` with no transitions without a journey; 4 orders + "B without A" written for each A channel |
| 3. Formal model | full path only (step 0); start from `$SM scaffold-formal` | `references/3-formal-model.md` | `missingModelIds` and `unmodeledMachineIds` empty and explorer without model error |
| 4. Reduction | **always** when a machine is created or changed | `references/4-reduction-verdict.md` | verdict for each merge recorded in `docs/states/formal/REDUCTION.md` |
| 5. Conformance | full path only (formalized domain) | `references/5-conformance.md` | conformance with no new divergence (known ones as `it.fails` or `known`) |
| 6. Everyday change | any behavior change | `references/6-everyday-change.md` | `$SM impact` with no stale citation + `$SM check` + tests |
| Orchestration | large work (several domains) | `references/7-orchestration.md` | agent reports checked by you in the code |

**Data pipelines, analytics or ML?** Same phases; first read `references/data/0-data-profile.md` (what changes: time as a region, the source contract as a guard, "metric is the screen", citations to SQL/YAML/JSON/DAG files, boundary data, and what the method does not cover).

Before any phase, read `references/pitfalls.md` (mistakes that have already cost a lot).

## Non-negotiable rules

1. **Design before coding; reduce before coding; code from the reduced machine.**
2. **Update the machine (mechanics) and the flow (what the person sees) in the same commit, rewriting the text** — an "updated" note at the top is not enough.
3. **Flow, business rule and code disagree → record it in `docs/flows/FINDINGS.md` and ask.** Do not choose on your own.
   **If you cannot ask** (subagent, run with no person): record it as an **open question** in FINDINGS, do not invent the rule, leave the defect explicit in the machine and open your report with the pending questions. This also applies to the phase approvals (e.g.: the phase 0 inventory): go ahead with your proposal marked as not approved.
4. **Citation by symbol** (`file#symbol`), never by line. When in doubt, write "not verified".
5. **"Same screen, different truth" is a defect**, not a detail: the person sees the same thing in two situations that should look different.
6. **A merge that looks safe can be a trap:** stored data that the screen does not show may support something else. Look for who reads the data before merging in the code.
7. **A business rule change goes through the person first.**

The project's agent rules (`templates/AGENT-RULES.md`) are added to CLAUDE.md/AGENTS.md/GEMINI.md by `$SM install-skill --for claude|agents|gemini`.

## Runnable examples (only `node`, nothing to install)

- `examples/order/` (TypeScript): machine, flow, model, reduction and conformance with a driver in the same process. `node conformance.ts`.
- `examples/load-python/` (Python): partition load with asynchronous batches; the method finds a batch counted twice, a load stuck by a lost batch and hidden partial rows. `node conformance.ts`.
- `examples/data-sql/` (Python + SQL on sqlite): boundary data finds a SQL that buckets by the UTC day instead of the local business day; the fixed SQL matches. `node conformance.ts`.
- `examples/data-dbt-airflow/` (dbt models + Airflow DAG): the schedule model is built from the DAG settings and finds that `catchup=False` leaves a day provisional forever; the dbt models run on sqlite in conformance. `node conformance.ts`.
- In each one: `$SM check` and `$SM reduce` work in the folder itself.
