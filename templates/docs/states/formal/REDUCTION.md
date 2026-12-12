---
type: Reduction Log
title: Reduction by bisimulation
description: Verdict recorded for each merge found by the reduction, per change.
---

# Reduction by bisimulation — mandatory record

Every machine created or changed goes through the reduction **before the code**: `fsmbench reduce <domain>` in the domains with a formal model, or by hand in the others (two states with the same output and the same outgoing transitions are one).

Verdict for each merge, irrelevant region or "same screen, different truth":
- **simplify:** the machine keeps the merged state and the code follows the reduced machine;
- **model/doc only:** the distinction does not exist in the code;
- **model gap:** the model does not observe something the person sees (adjust `observe`);
- **trap:** stored data that supports something else (never merge in the code);
- **slice artifact:** the merge disappears in a larger slice (confirm by widening it);
- **no merge:** record the numbers; a hypothetical screen tested = **experiment**, with the verdict it would be;
- **same screen, different truth:** defect → `../../flows/FINDINGS.md`.

Also read the **pairs in the same class** line from `reduce`: configurations that the person does not tell apart only in that context need a verdict like a merge.

Known limit: the reduction works on points with no message in flight. To see states "in the middle" (failure between two batches, partial load), the slice treats the deliveries as external events.

## Record per change

| Date | Change / machine | Command | Merges and verdict |
|---|---|---|---|
