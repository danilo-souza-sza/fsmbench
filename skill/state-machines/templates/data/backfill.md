---
type: State Machine
title: Backfill (template)
description: Template machine for a re-run of a date range.
tags: [template, data]
---

# NN — Backfill: (date range)

**Lives in:** (where the request and its progress are stored — memory only is a red flag) · **Source of truth:** ?
**Interacts with:** the daily run (**A**, may overlap), the day partitions it rebuilds (**S**).

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
| `requested` | Transient | asked, not started | start | |
| `running` | Transient | rebuilding day by day | done / failed / process dies (deadline?) | days show `backfilling`? |
| `done` | Fixed | all days rebuilt | — | |
| `failed` | Fixed | stopped in the middle | resume? from which day? | which days are rebuilt? |

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|
| 1 | `requested` → `running` | worker picks it | A | — | | (to be created) | (to be created) |
| 2 | `running` → `done` | last day rebuilt | S | — | | (to be created) | (to be created) |
| 3 | `running` → `failed` | a day fails / the process dies | A | — | **partial range** | (to be created) | (to be created) |
| 4 | (any) → same | the daily run rebuilds a day of the range at the same time | A | overlap | **double count? last writer wins?** | (to be created) | (to be created) |
