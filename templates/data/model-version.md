---
type: State Machine
title: Model version (template)
description: Template machine for a trained ML model going through the registry.
tags: [template, data]
---

# NN — Model version: (model name)

**Lives in:** the model registry · **Source of truth:** the registry's stage per version.
**Interacts with:** training job (**A**: completion callback), evaluation gate (**S**), serving (**S**), drift monitor (**A**: alert).

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
| `training` | Transient | job running | callback (deadline? lost callback?) | |
| `candidate` | Transient | trained, waiting for the gate | gate | |
| `rejected` | Fixed | lost to the production model at the gate | — | **visible to whom?** |
| `shadow` | Transient | receives traffic, answers ignored | promote / reject | |
| `production` | Transient | serves | rollback / replaced | status page: version |
| `archived` | Fixed | replaced or rolled back | — | |

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|
| 1 | `training` → `candidate` | training finished | A | **is this run still the latest?** | | (to be created) | (to be created) |
| 2 | `candidate` → `shadow` / `rejected` | gate | S | metric beats production (direction? ties?) | | (to be created) | (to be created) |
| 3 | `shadow` → `production` | promote | S | exactly one production | previous → `archived` | (to be created) | (to be created) |
| 4 | `production` → `archived` | drift alert | A | a previous version exists? | previous back to `production` | (to be created) | (to be created) |

What this machine does **not** cover (put the right test in place): train/serve parity, leakage, metric choice,
drift thresholds, model quality — see `references/data/ml-and-out-of-scope.md` in the skill.
