---
type: Reference
title: Flows guide
description: How to use the flows (journeys) of this project and the format of each flow file.
---

# Flows (journeys)

The flow keeps only what matters to the business and to the user: goal, entry, business rule, what the person sees in each situation, what must never happen and the end-to-end test. The **mechanics** (states, transitions, channels) stay in the machines (`../states/`), and the flow points to them.

## How to use it (AI and people)

0. **New feature or behavior change:** design it first in the machines (elements, states, transitions with S/A channel, invariants) and in the flow's Path; **created or changed a machine → run the reduction** and record the verdict; only then write the code, from the reduced machine.
1. **Before coding:** `fsmbench impact <base>` lists the machines and flows touched; read the Path, what the person sees and the "must never happen".
2. **Flow, business rule and code disagree:** record it in `FINDINGS.md` and ask before choosing.
3. **After changing:** rewrite the machine (mechanics) and the flow (what the person sees) in the same commit; `fsmbench check` with no problems.

## Format of each flow (`NN-<topic>.md`)

```
#### FLOW.ID — Name
- **Goal:** …
- **Entry:** …
- **Business rules:** …
- **Path:** 01#1 → 01#3 · variation: 01#2
- **What the person sees:** table situation × screen/text × button → destination
- **Must never happen:** …
- **End-to-end test:** …
- **Findings:** …
```
