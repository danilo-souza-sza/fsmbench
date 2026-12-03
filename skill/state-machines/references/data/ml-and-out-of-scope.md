# ML lifecycle, and what the method does not cover

## ML: what fits

The lifecycle is a state machine with asynchronous channels — exactly what the method is good at:

- training job → completion callback (**A**): late callback of an old run, lost callback, duplicate callback;
- evaluation gate (**S**): candidate vs production;
- registry stages: candidate → shadow → production → archived; exactly one production;
- drift monitor → alert (**A**): during a promotion, repeated, without real drift; rollback target exists?
- status page: which version serves, rejected and rolled-back versions visible?

Template: `templates/data/model-version.md` (via `$SM init --data`).

Model metrics as **ordinal ghost regions** (`bad < baseline < good < better`) so the gate is a finite decision; in
conformance, make the synthetic data produce clearly separated metrics (assert the margin in the driver) or noise
shows up as divergences. A real training run per script is slow: keep the light mode to a few hundred scripts.

## What the method does not cover — use these instead

| Risk | Why the method misses it | Use |
|---|---|---|
| Train/serve skew (feature transformed differently at serving) | the model sees version names, not feature values | a parity test: same raw input through the training and the serving transform, compare |
| Leakage (validation rows in training, target in features) | leakage that keeps the order of models is invisible to the gate model | split checks (no overlap of ids/time), a leakage test on a known-leaky feature |
| Wrong metric or direction at the gate | caught only if it reorders models in your ghost regions | a unit test of the gate with a worse model that must be rejected |
| Drift detector threshold, false-positive rate | the alert is an external event | backtest the detector on labeled periods |
| Model quality, calibration | outside any state | offline evaluation, holdout, calibration curves |
| SQL aggregation, units, timezone | only visible if the data hits the edge | boundary data (`metric-is-the-screen.md`) + data tests |
| Data quality (nulls, ranges, schema drift) | not behavior | data tests / contracts at the source |

Write these in the machine's "Completeness checks" or in FINDINGS as "covered by: …" so a reader does not assume the
method covered them.
