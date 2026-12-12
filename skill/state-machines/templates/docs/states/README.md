---
type: Reference
title: State machines guide
description: Vocabulary, file format and rules of the state machines of this project.
---

# State machines

> **Why it exists.** The flows (`../flows/GUIDE.md`) describe **paths**. To prove that no path was left out, we describe the **machine**: each element with state, all its states (fixed and transient), all the transitions and how the elements talk to each other.
> The system is usually **GALS** (globally asynchronous, locally synchronous): inside a request or transaction everything is synchronous; between elements, events arrive with no common clock and no guaranteed order (webhook, queue, job, late data, another tab, retry).

## Vocabulary

- **Element:** something with its own state (persistent or per session): an order, a partition, a subscription, a session.
- **State variables:** the real fields that make up the state. The state is the relevant combination of them.
- **Fixed state:** only leaves through an event. **Transient state:** in progress or with a deadline; **it always has a declared deadline or end event**.
- **Trigger:** `U` a person's action · `W` webhook / external message · `T` time, job, expiration · `E:<element>` another element · `C` load or reload.
- **Channel:** **S** synchronous (same request or transaction, guaranteed order) · **A** asynchronous (order not guaranteed, may not arrive and may arrive twice).
- **Output (decoding):** what each state **shows** (screen, text, report, operator panel). Output decoded from the wrong variable is a classic defect.

## Format of each machine (`NN-<element>.md`)

```
---
type: State Machine
title: <Element>
description: <one sentence: what the element is and where its state lives>
tags: [optional, short]
x-fsmbench-domain: <domain>
x-fsmbench-code-states: [path/file.ts#Type, path/module.py#EnumOrLiteral, path/module.py#Class.field]
x-fsmbench-internal-transitions: [7, M1.2]
---

# NN — <Element>

**Where it lives:** table, document, memory, queue · **Owner of the truth:** who decides in case of divergence
**State variables:** field | type | meaning | file#symbol

## States
| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |

## Transitions
| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |

## Completeness checks
- States with no exit (except declared final ones) · transient states with no deadline · transitions with no test · impossible combinations that the code accepts

## Defects found
| Type (race · state with no exit · wrongly decoded output · lost event · transition with no way back · invalid combination) | Description | Source | Finding |
```

## The docs are an OKF v0.3 bundle

Every document starts with a YAML frontmatter block (`---` … `---`) whose `type` is one of these fixed values, plus a `title` and a one-sentence `description`:

| `type` | Document |
|---|---|
| `State Machine` | a machine (`NN-<element>.md`); `x-fsmbench-code-states` and `x-fsmbench-internal-transitions` only exist here |
| `Flow` | a flow (`../flows/NN-<topic>.md`) |
| `Interaction Analysis` | `INTERACTIONS.md` and the parts under `interactions/` |
| `Reduction Log` | `formal/REDUCTION.md` and the logs under `formal/reduction/` |
| `Findings` | `../flows/FINDINGS.md` |
| `Archive` | everything under a `resolved/` folder |
| `Reference` | guides such as this one |

`index.md` is **generated** in every folder (`fsmbench index`) and never edited by hand; `fsmbench check` fails when a machine or flow lacks `type`, `title` or `description`, or when an `index.md` is stale. **New file → frontmatter + `fsmbench index`.** The older HTML comments (`<!-- code-states: … -->`, `<!-- internal-transitions: … -->`) are still accepted when the frontmatter key is absent.

## Rules

0. **Stable transition IDs:** the first column is the ID, cited in the flows as `NN#id`. Never renumber or reuse; a transition that stops existing stays in the table marked "(removed on YYYY-MM-DD)" and leaves the flows. A transition without a journey (internal cleanup) goes in the frontmatter list `x-fsmbench-internal-transitions`.
1. **Citations by symbol, never by line:** `file#symbol`; test: `file.test.ts › title` or `test_x.py › name`. `check` verifies them (the examples below are in a code block so they are not checked):
   ```
   src/order.ts#Order.pay     jobs/load.py#Load.receive_batch     server.ts#POST /api/x     several: file#a,b
   ```
2. **Code states in the machine:** every value of the types listed in `x-fsmbench-code-states` appears in the State column. TypeScript: union of literals or interface field. Python: `Enum`/`StrEnum` (by **value**; `auto()` by name), `Literal[...]` or `Class.field: Literal[...]`.
3. **Behavior changed → update the machine in the same commit**, and run the reduction before coding (see `formal/REDUCTION.md`).
4. **Read little.** The machine describes the **current** behavior; history lives outside it.
   - Which transitions a change touches: `fsmbench impact <base>` (lists `NN#id  From → To · Trigger · Channel`). To read only those rows: `fsmbench row 01#3 02#1`; to read only one flow node: `fsmbench node LOAD.DAILY`. Open the whole machine or flow only to add or change a state, transition or node.
   - **A fixed defect leaves the machine:** move the row from `## Defects found` to `resolved/NN-<element>.md`. Only open defects (or fixes with a declared residue) stay. Same for findings: a fixed row moves from `../flows/FINDINGS.md` to `../flows/resolved/FINDINGS.md`.
   - **A file that passes ~30 KB and mixes independent subjects becomes index + parts**, keeping the ids: `INTERACTIONS.md` → `interactions/` (order analysis per domain); the reduction record → `formal/reduction/log-<domain>.md`. A machine is never split: the element is the unit.
