# 3. From the machine to the formal model

The model is a small Statechart, written in TypeScript (even in a Python project), that the engine explores exhaustively.
Import from `scripts/lib/index.mjs` (Node 22 runs `.ts` directly; use explicit extensions: `./model.ts`).

## Start from the generated skeleton

`$SM scaffold-formal docs/states/NN-name.md [--py]` writes `formal/<name>/model.ts` (one region with the machine's
states, one `t(...)` per transition row, the screen texts), `conformance.ts` (IDs check, explorer, scripts, coverage)
and, with `--py`, `driver_<name>.py`. It never overwrites. Then do by hand what a table cannot say: guards,
`A(...)` emissions (asynchronous rows are marked), ghost regions, rows marked TODO ("no state change"), invariants.

## Skeleton

```ts
import { A, and, is, region, transitions, type Model } from '<skill>/scripts/lib/index.mjs';
const { list, t } = transitions();
t(['01#1'], 'order', 'open', 'paying', 'person.pays', undefined, A('gateway.confirms'));   // asynchronous emission
t(['01#3'], 'order', 'paying', 'paid', 'gateway.confirms');
export const model: Model<{ status: string; charged: string }> = {
  regions: [region('order', '01', ['open', 'paying', 'paid', 'cancelled'], 'open')],
  transitions: list,
  externalEvents: ['person.pays', 'person.cancels'],
  initial: () => ({ order: 'open' }),
  observe: c => ({ status: c.order, charged: String(c.order === 'paid') }),
  invariants: [{ id: 'I1', description: '...', checkAt: 'always', fidelity: 'exact', holds: c => true }]
};
```

## Semantics (the engine's contract)

- **One region per state variable** that matters; orthogonal regions react to the same event in the same step.
- In each region **at most one** transition fires per event; two enabled = model error (the engine throws). Guards read the state **from before** the event.
- An **S** emission is processed right away; an **A** emission stays pending — the explorer delivers it out of order, duplicates it or loses it.
- An event with no enabled transition is ignored (that is how "a late message does nothing" is modeled). The machine's "nothing happens" rows go in the model's `ignoredIds` (modeled by absence), for the ID check in both directions.
- `ids` of each transition = the machine's `NN#id` rows that it implements (traceability; a test checks that they exist).

## Good practices

1. **Small:** 1 or 2 instances of each thing (one order, two batches). The state space explodes fast.
2. **`observe` = what the person sees and has**, in finite values, separating **screen** (what appears) from **truth** (what they have, paid, lost). "Same screen, different truth" comes out of this separation.
   The **screen** is the **text/indicator the person sees** ("processing payment", "cancelled — amount refunded"), not the state name. With the state name as the screen, no merge is possible and the reduction says nothing.
3. **Invariants** = the flow's "must never happen". `checkAt: 'quiescent'` for "with nothing in flight, it does not get stuck".
   - This is safety, not liveness: with a deadline (timer) modeled, the state "empty queue and still waiting" stays reachable before the deadline fires. Model the deadline as an external event (`time.expires`) and write the invariant as "with nothing in flight, **and with the deadline no longer able to fire**, it does not get stuck":
     ```ts
     import { enabledEvents } from '<skill>/scripts/lib/index.mjs';
     { id: 'I2', checkAt: 'quiescent', fidelity: 'exact', description: 'waiting only while the deadline can still expire',
       holds: c => c.booking !== 'waiting' || enabledEvents(model, c, ['time.expires']).length > 0 }
     ```
   - `historyEvents` merges consecutive repetitions of the same event: to count "happened at most once", use a counter region in the model, not the history.
4. **Ghost variable** (only to measure an invariant, e.g.: "the person asked to delete") is allowed — declare it in the model header.
5. **The model is the rule** (the right behavior, as the machine and the flow say), not a copy of the code. The difference between the two is exactly what conformance finds: a model copied from the code, defect included, makes conformance pass and hides the defect. A known defect enters the model only as an **option** (e.g.: `{ defect1: true }`), so the explorer shows its consequence on an invariant — the default model is still the rule.
6. The model's simplifications are written in the header (what it does **not** cover).

## External system that answers X **or** Y

Charge approved or declined, shipment delivered or returned: `A('confirms', 'declines')` would emit **both** answers. Model the choice as a ghost region decided by an external event, and a single delivery:

```ts
// ghost region `card`: ['approves', 'declines'], starts at 'approves'; declare it in the model header
t([], 'card', 'approves', 'declines', 'scenario.card_declined');   // no ID: it does not exist in the machine or in the code
t(['01#1'], 'booking', 'free', 'waiting', 'person.books', undefined, A('gateway.responds'));
t(['01#2'], 'booking', 'waiting', 'confirmed', 'gateway.responds', is('card', 'approves'));
t(['01#3'], 'booking', 'waiting', 'free', 'gateway.responds', is('card', 'declines'));
```
In conformance, put the ghost event in `onlyWhenEnabled` and have the driver configure the gateway fake when it receives it.

## Model checking

```ts
import { explore } from '<skill>/scripts/lib/index.mjs';
explore(model, { name, description, alphabet, maxExternal: 4 }, { maxDepth: 12, maxQueue: 4, maxStates: 100_000, historyEvents: new Set(),
  faults: { name: 'drop-and-duplicate', canDuplicate: () => true, canDrop: () => true } });
```
Small scenarios (alphabet of 3–8 events). `violations` brings the shortest path to each broken invariant. A counterexample of a known defect becomes a regression test; when it is fixed, the test flips.

## IDs and known defects without a test runner

- `missingModelIds(model, [{ nn: '01', text: <content of the .md> }])` (or the `machineDocs` from `loadMachinesAndFlows`) returns the model's `NN#id` that do not exist in the machine; `unmodeledMachineIds(model, docs, outside)` returns the reverse, machine transitions the model does not cover (`outside` = the ones left out on purpose, with the reason in the model header). Both must return `[]`.
- Without vitest/pytest, represent the `it.fails` as **expected violations per scenario** and fail if one more appears **or** if an expected one disappears (defect fixed → update the list): see `examples/load-python/conformance.ts` (`EXPECTED` in the explorer, `known` in conformance).

## Exit gate

Model with no error (deterministic), `missingModelIds` and `unmodeledMachineIds` empty, scenarios running in the project's tests.
