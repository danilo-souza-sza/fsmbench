---
type: State Machine
title: Source delivery (template)
description: Template machine for the contract of an upstream source.
tags: [template, data]
---

# NN — Source delivery: (upstream system)

The contract of an upstream source, written as a machine so the model can enforce it (guards) and the findings can
name what happens when it is broken.

| Property | Value | Modeled as |
|---|---|---|
| Lateness bound | N days / hours | deliveries enabled only while `age < N` (guard; `onlyWhenEnabled` in conformance) |
| Duplicates | at least once? exactly once? | a repeated delivery transition (`landed YES → YES`) |
| Ordering | any order? | deliveries are separate external events |
| Loss | can it lose? is there a replay? | explorer fault `canDrop` |
| Out of contract | what if it delivers after the bound? | a transition marked "outside the model" + a finding |
| Corrections | updates / deletes of past events? | a separate event, never "just another insert" |

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|
| 1 | (any) → same | delivery within the contract | A | age < N | lands | (to be created) | (to be created) |
| 2 | (any) → same | repeated delivery | A | — | lands again | (to be created) | (to be created) |
| 3 | (any) → same | delivery beyond the contract | A | age ≥ N | **decide** | (to be created) | (to be created) |
