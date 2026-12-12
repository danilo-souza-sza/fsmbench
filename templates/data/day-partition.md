---
type: State Machine
title: Day partition (template)
description: Template machine for one business day of a table or metric.
tags: [template, data]
---

# NN — Day partition: (table or metric)

**Lives in:** (table + status column/marker) · **Source of truth:** (the source's events, bucketed by the **local** business day — which timezone?)
**Interacts with:** source (**A**: late up to N days, at least once), daily run (**S**), backfill (**A**).

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
| `no data` | Transient | never built | first run | (empty / "—") |
| `provisional` | Transient | built while younger than the lateness bound | run at age = lateness bound | number + "provisional" |
| `final` | Fixed | built at age ≥ lateness bound | — (or: data beyond the contract → ?) | number + "final" |
| `failed` | Transient | last run failed | retry / next run (deadline?) | last good number? error? |
| `backfilling` | Transient | a backfill rebuilds it | backfill done (what if the process dies?) | ? |

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|
| 1 | (any) → same | an event lands | A | within the lateness bound | raw row | (to be created) | (to be created) |
| 2 | (any) → same | the same event lands again | A | — | counted once (dedup key?) | (to be created) | (to be created) |
| 3 | → `provisional` | run | S | age < bound | publishes number so far | (to be created) | (to be created) |
| 4 | → `final` | run | S | age ≥ bound | publishes final number | (to be created) | (to be created) |
| 5 | → `failed` | run fails | A | after retries | ? | (to be created) | (to be created) |
| 6 | → `backfilling` → previous status | backfill | A | — | rebuild | (to be created) | (to be created) |
| 7 | `final` → ? | an event lands beyond the bound | A | out of contract | **decide**: ignore, quarantine, reopen? | (to be created) | (to be created) |

## Questions this element always raises

- Which day does an event at 23:30 local belong to? (test it with `machines_driver.data.edge_events`)
- Can a run and a backfill rebuild the same day at the same time? Last writer wins?
- A run missed while the scheduler was down: is it ever run (catch-up)? Until when is the day "provisional"?
