---
type: State Machine
title: Pipeline run (template)
description: Template machine for one scheduled run of a DAG or job.
tags: [template, data]
---

# NN — Pipeline run: (DAG / job)

**Lives in:** the scheduler (Airflow, cron, ...) · **Source of truth:** the scheduler's run record.
**Interacts with:** the warehouse (**A**), the partitions it rebuilds (**S**), retries (**A**).

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
| `queued` | Transient | waiting for a slot (`max_active_runs`?) | start | (scheduler UI) |
| `running` | Transient | tasks executing | success / failure / timeout (deadline?) | |
| `up_for_retry` | Transient | a task failed, retries left | retry delay | |
| `success` | Fixed | all tasks done | — | |
| `failed` | Fixed | retries exhausted | manual re-run? alert? | who is told? |

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|
| 1 | `queued` → `running` | slot free | S | concurrency limit | | (to be created) | (to be created) |
| 2 | `running` → `up_for_retry` | task fails | A | retries left | **is the task idempotent?** | (to be created) | (to be created) |
| 3 | `running` → `success` | last task done | A | — | partitions published | (to be created) | (to be created) |
| 4 | `up_for_retry` → `failed` | retries exhausted | A | — | alert? | (to be created) | (to be created) |
| 5 | (missed) → ? | scheduler was down at the fire time | A | `catchup`? | run later or never | (to be created) | (to be created) |
