---
type: State Machine
title: Day partition of daily revenue
description: One business day of the daily revenue metric, from no data to final.
x-fsmbench-domain: revenue
x-fsmbench-code-states: [dags/daily_revenue.py#DayStatus]
x-fsmbench-internal-transitions: [5, 8]
---

# 01 — Business-day partition (dbt + Airflow)

**Lives in:** the warehouse table built by `models/marts/daily_revenue.sql` and the status returned by `dags/daily_revenue.py#mark_status`. **Source of truth:** the orders delivered by the source, bucketed by the local business day (`dbt_project.yml#vars.business_tz_offset`).
**Interacts with:** the order source (**asynchronous**: late up to `dbt_project.yml#vars.lateness_days` days, at least once) and the Airflow scheduler (`dags/daily_revenue.py#daily_revenue`: `dags/daily_revenue.py#catchup`, `dags/daily_revenue.py#max_active_runs`, retries in `dags/daily_revenue.py#default_args`).

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
| `no data` | Transient | no run rebuilt the day yet | first run | no row for the day |
| `provisional` | Transient | rebuilt while younger than `lateness_days` | the run at age `lateness_days` | the number and "provisional" |
| `final` | Fixed | rebuilt at age `lateness_days`: the source can no longer deliver for it | — | the number and "final" |

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|
| 1 | (any) → same | an order lands | A | — | row in `raw_orders` | `dags/daily_revenue.py#load_orders` | `conformance.ts` |
| 2 | (any) → same | the same order lands again | A | — | counted once by `models/staging/stg_orders.sql#order_id` | `models/staging/stg_orders.sql#stg_orders` | `conformance.ts` |
| 3 | (any) → `provisional` | daily run rebuilds the day | S | age < `lateness_days` | publishes the number so far | `dags/daily_revenue.py#mark_status` | `conformance.ts` |
| 4 | (any) → `final` | daily run rebuilds the day | S | age = `lateness_days` | publishes the final number | `dags/daily_revenue.py#mark_status` | `conformance.ts` |
| 5 | (any) → same | a day passes (the schedule fires) | S | — | the day gets older | `dags/daily_revenue.py#schedule` | `conformance.ts` |
| 6 | (any) → same | the scheduler is down when the run should fire | A | scheduler down | the run is missed | `dags/daily_revenue.py#catchup` | `conformance.ts` |
| 7 | (any) → status of the missed run | the scheduler is back | A | `catchup=True` and a run was missed | the missed run runs (with `catchup=False` it never does) | `dags/daily_revenue.py#catchup` | `conformance.ts` |
| 8 | (any) → same | dbt rebuilds the models | S | — | `models/marts/daily_revenue.sql#revenue_cents` per `models/marts/daily_revenue.sql#order_day` | `models/marts/daily_revenue.sql#daily_revenue` | `conformance.ts` |

## Invariants

- **I2:** a day past the lookback window, with the scheduler up, is final.
- Airflow's own semantics (catchup, retries, `max_active_runs`) are **modeled from the DAG settings, not tested**: Airflow is the external system here.
