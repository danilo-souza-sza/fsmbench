# 4. Reduction and verdict (simplify before coding)

**Mandatory whenever a machine is created or changed, before the code.**

- Domain with a model: declare it in the `reduceModule` and run `$SM reduce <domain>`.
- Domain without a model: by hand — two states with **the same output for the person** and **the same outgoing transitions** are one.

```ts
// machines.reduce.ts (reduceModule)
import { model } from './model.ts';
export const domains = { order: { model, slices: { purchase: { setup: [], events: ['person.pays', 'person.cancels'] } },
  options: { business: ['order'], screen: ['status'], truth: ['charged'] } } };
```

## What the engine returns and what to do

| Output | Means | Possible verdict |
|---|---|---|
| **merges** `region A~B` | the person never tells the two states apart | see table below |
| **pairs in the same class** | two configurations that the person does not tell apart but the business does (only in that context: not a merge of the whole state); they come with the configuration and the path | same verdict as a merge, for that context; never record "no merge" without reading this line |
| **irrelevant regions** | the whole region changes nothing the person sees | slice artifact, ghost variable, or leftover state in the code |
| **same screen, different truth** | the same screen in two situations with different truth | **defect** → FINDINGS |

For each merge, look in the code for **who reads** the distinction, and choose:

1. **Simplify** — the distinction exists in the code and nobody reads it (field, `if` branch, React state, reservation). The machine keeps the merged state and the code follows the machine. Real examples: a "15 days" notice that no screen showed; an e-mail reservation redundant with another one; the same rule written in three places.
2. **Model/doc only** — the distinction does not exist in the code (already merged) or exists only in the model. Adjust the machine, not the code.
3. **Model gap** — `observe` does not see something the person sees (e-mail received, owner's list, export). Add it to `observe` and reduce again.
4. **Trap** — the screen is the same, but **a stored piece of data supports something else** (free export window tied to the end date of an expired pass; cancelled record that still forwards late webhooks). **Never merge in the code.** Record why, so nobody "simplifies" it later.
5. **Slice artifact** — the merge disappears in a larger slice (the counter only goes up to 2 in the slice; the event that tells them apart was left out of the alphabet). Confirm by widening the slice before concluding.
6. **No merge** — the engine found nothing. Record "no merge" with the numbers. If you tested a hypothetical screen (e.g.: two states with the same text), record it as an **experiment**, with the verdict it *would* be (usually trap or simplify), without mixing it with the classes above: "model/doc only" means the distinction **does not exist in the code**, which is something else.

## Limits (read before concluding "there is nothing")

- The reduction only looks at points **with no message in flight**: states "in the middle" (paying, refunding, failure between two batches) do not show up. To see them, use `withExternalDeliveries(model)` in a separate domain and put the deliveries in the slice's alphabet:

```ts
import { withExternalDeliveries } from '<skill>/scripts/lib/index.mjs';
export const domains = {
  order: { model, slices: { purchase: { events: ['person.pays', 'person.cancels'] } }, options },
  'order-deliveries': { model: withExternalDeliveries(model), slices: { all: { events: ['person.pays', 'person.cancels', 'gateway.confirms'] } }, options }
};
```
- Pending messages are treated as a set (it assumes a consumer that deduplicates): duplication and loss are covered by the explorer and by conformance, not here.
- The whole model rarely fits: work in slices.
- "Proof of equivalence" of a refactoring: before and after, same slice, **same number of classes** (the configurations may drop).

## Record (exit gate)

One row in `docs/states/formal/REDUCTION.md` per change: date, machine, command, numbers (configurations → classes), each merge with its verdict. Only then write the code.

The record is a log that only grows. When it passes ~30 KB, keep the summary (simplifications, traps, verdict legend) in `REDUCTION.md` with an index, and move the rows to `docs/states/formal/reduction/log-<domain>.md`. A new row goes into the file of the domain of the **first machine changed** (once, even when the change crosses domains); a change reads and writes only that file.
