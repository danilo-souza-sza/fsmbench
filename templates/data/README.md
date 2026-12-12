---
type: Reference
title: Data machine templates
description: Starting-point machines for data pipelines and ML, to copy into the machines folder.
---

# Data machine templates

Copy the template of each element you have into `docs/states/NN-name.md` (next free NN), fill in its frontmatter (`title`,
`description`; add `x-fsmbench-code-states: [file#Type]` when the code has a status type; drop the `template` tag),
replace every `(to be created)` and run `fsmbench index`.
They are starting points: delete rows that don't exist in your pipeline, add the ones that do.
See the skill's `references/data/` for the patterns (time, metric as screen, SQL/config, ML).

| Template | Element | Typical asynchronous channels |
|---|---|---|
| `day-partition.md` | one business day (or hour) of a table / metric | source deliveries (late, duplicated), daily run, backfill |
| `pipeline-run.md` | one scheduled run of a DAG / job | scheduler, retries, the warehouse |
| `backfill.md` | a re-run of a date range | daily run running at the same time |
| `source-delivery.md` | the contract of an upstream source | lateness bound, at-least-once, out-of-contract data |
| `dashboard-freshness.md` | what the reader of a dashboard / report sees | partition status, refresh |
| `model-version.md` | a trained ML model through the registry | training callback, evaluation, drift alert |
| `interactions-data.md` | the 4 orders + "B without A" pre-filled for the channels above | — |
