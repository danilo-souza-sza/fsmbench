---
type: State Machine
title: Day partition of daily revenue
description: One business day of the daily revenue metric, from no data to final.
x-fsmbench-domain: revenue
x-fsmbench-code-states: [pipeline.py#DayStatus]
x-fsmbench-internal-transitions: [4, 6]
---

# 01 — Business-day partition (daily revenue)

**Lives in:** the warehouse (`raw_orders`) and the published number (`pipeline.py#Pipeline`). **Source of truth:** the orders the source delivered, bucketed by the **local** business day (America/Sao_Paulo).
**Interacts with:** the order source (**asynchronous**: late up to 2 days, at least once) and the daily scheduler.

## States

The status is what the analyst sees next to the number. The number itself is `models/daily_revenue.sql#revenue_cents`, shown in units.

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
| `no data` | Transient | the day was never run | first run | "—" |
| `provisional` | Transient | last run happened while the day was younger than `pipeline.py#LATENESS_DAYS` | first run at age ≥ 2 | the number and "provisional" |
| `final` | Fixed | last run happened at age ≥ 2: the source can no longer deliver for this day | — | the number and "final" |

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|
| 1 | (any) → same | an order lands | A | day younger than 2 days | row in `raw_orders` | `pipeline.py#Pipeline.land` | `conformance.ts` |
| 2 | (any) → same | the same order lands again | A | day younger than 2 days | duplicate row, counted once by `models/daily_revenue.sql#dedup` | `pipeline.py#Pipeline.land` | `conformance.ts` |
| 3 | `no data`/`provisional` → `provisional` | daily run | S | age < 2 | publishes the number so far | `pipeline.py#Pipeline.run` | `conformance.ts` |
| 4 | (any) → same | an order lands more than 2 days late | A | outside the source's contract | not modeled (the source promises it never happens) | — | — |
| 5 | (any) → `final` | daily run | S | age ≥ 2 | publishes the final number | `pipeline.py#Pipeline.run` | `conformance.ts` |
| 6 | (any) → same | a day passes | S | — | the day gets older | `pipeline.py#Pipeline.tick` | `conformance.ts` |

## Completeness checks

- `provisional` has no deadline of its own: it ends with the first run at age ≥ 2 (a missed run keeps it provisional).

## Invariants

- **I1:** a final number is the right number (all orders of the local day, each once).
