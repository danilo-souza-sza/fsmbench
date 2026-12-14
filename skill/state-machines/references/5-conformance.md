# 5. Conformance code × model

The same script of events runs on the model and on the **real code**, comparing the state at each step. It was the technique that found the most new defects (the others only confirm what is already known).

## Pieces

- `randomScripts(model, alphabet, { runs, depth, seed, duplicate, lose, unsolicited, onlyWhenEnabled })`: random scripts; deliveries show up as `>event`, out of order; with `duplicate`/`lose`, repeated and lost; with `unsolicited: { events, probability }`, messages that **nobody asked for** (forged webhook, action in the external panel). Fixed seed = reproducible.
  - Alphabet events are drawn **in any state**: the model ignores what is not enabled and the code has to ignore it too (the person cancels what has already ended — that is a test). An event that only makes sense when the model accepts it (e.g.: a ghost event that picks the scenario) goes in `onlyWhenEnabled`.
  - An event outside `model.externalEvents` is an error, and so is an `unsolicited` event that the model never emits. `explore` returns `outsideAlphabet`: external events the scenario does not visit — check them. When adding an external event to the model, also add it to the scenarios' alphabet — otherwise conformance passes without visiting the new state.
- `conform(model, driver, scripts, translateModel, fields, { known, onKnown, shrink })`: first **new** divergence or `null`, with the script already **shrunk to the minimum** with the same symptom (field and values); `shrink: false` turns it off (fixed script written by hand). A field that exists neither in the model nor in the code is an error. `formatDivergence` shows the script up to the step.
  - `known(d)` = known defect (FINDINGS): the (already shrunk) script is noted in `onKnown` and conformance moves on to the next one — the known defect does not hide the others. Match on the exact symptom (field **and** values), not only on the field.
- **For a person to look at one run:** `replayHtml(title, await replay(model, d.script, translateModel, driver))` returns one self-contained HTML page that draws the run as a timing diagram (a column per step, a lane per region that changes, a line per message, model × code per field) with what is wrong in red; the third argument takes `problem` (the sentence shown on top, e.g. the broken rule) and `labels` (plain words for the model's names: `{ d1: 'Reminder e-mail', 'd1=SENT': 'delivered', '*=NO': 'no' }`). Always pass `labels` for the regions, events and fields that appear in the run: the model's codes mean nothing to the reader; `replay(model, violation.trace, translateModel)` does the same for a model-checking trace, without the code column. Write it to a file only when a person asks to see it; to decide what to fix, the text of `formatDivergence` is enough.
- **TypeScript driver (same process):** an object with `reset`, `apply(event)`, `observe()` calling the code directly (see `examples/order/conformance.ts` in this skill).
- **Python driver:** `ProcessDriver('python3', ['driver.py'], { cwd, env: { PYTHONPATH: '<skill>/scripts/python' } })` and, in Python:

```python
from machines_driver import Driver
d = Driver()
@d.on_reset
def reset(): ...
@d.on("job.starts")
def starts(): ...
@d.on_prefix(">source.batch.")
def batch(event): ...          # receives the full name
@d.on_observe
def observe() -> dict: return {"state": ..., "rows": ...}
if __name__ == "__main__": d.serve()
```

Full example with Python: `examples/load-python/` (`node conformance.ts`: the batch counted twice is a known defect via `known`; the script fails if a new divergence appears or if the defect disappears where it was expected).

## Speed without losing verdicts

- **Only when each driver has its own state** (in memory, its own sqlite file or schema), pass several drivers — one
  process each — and the scripts run in parallel. Drivers that share a database file, a directory, a warehouse test
  dataset or module-level state race each other (false divergences, or hidden ones): pass one driver.
  `conform(model, [d1, d2, d3, d4], scripts, ...)`. With isolated state, the verdict is the same as with one driver: results are judged in
  script order, `known` is called in the same order, and known defects are shrunk in parallel.
- The Python driver takes a whole script per round trip (`run` command) — automatic with `ProcessDriver`.
- Duplicate scripts and scripts that are a prefix of another are skipped (their steps are compared anyway).
- `scriptCoverage(model, scripts)` lists the model transitions the scripts **never fired**: print it with the result.
  A transition that never fires was never compared with the code — fix the alphabet or the scenario, not the count.
- Measured on the evaluation projects, with identical output: 11–15 s → 2 s (analytics), 91 s → 21 s (ML full mode).
- Not a speed-up: stopping early once coverage "looks saturated" was measured and dropped — rare transitions show up
  late and it lost 2–4 of them in several seeds. Keep a fixed count; use a light count per commit and a full one in CI.

## How to write it well

1. **Fakes of the external systems** (gateway, source, database) **controlled by the script**: the delivery `>x` is the moment the fake answers. No real network.
2. **The translation** (code → model fields) is the most delicate part: compare only what the person sees and has. If the translation is wrong, conformance lies.
3. **Start with no faults** (order only), then `duplicate`, then `lose`, then `unsolicited`. Each level finds a class of defect.
   Without `unsolicited`, the scripts only deliver what the model emitted: a code guard for an unexpected message may be missing and the random tests pass (this happened while validating the skill).
4. **Fixed scripts** for the new transitions and for the edges (unsolicited message, repeated after the end): short, readable, one per case.
5. **Test the test:** temporarily swap the code for a version with the guard removed (mutant) and confirm that conformance flags it.
6. **Divergence:** decide whether the error is in the **model** (fix the model and the machine) or in the **code** (defect → FINDINGS). Known defect not fixed now:
   - with a test runner: `it.fails` with the minimal script (when fixed, the `it.fails` starts failing — turn it into a normal test);
   - in the random scenarios: `known` by the exact symptom, and fail if the defect **disappears** where it was expected (it was fixed: update FINDINGS and the list).
7. Heavy scripts: light mode in the default test run (few scripts), full mode under an environment variable, with a generous timeout.

## Exit gate

Conformance with no new divergence; known ones as `it.fails` or `known`, with a reference to the finding.
