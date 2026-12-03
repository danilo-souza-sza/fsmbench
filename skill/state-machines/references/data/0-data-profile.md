# Data profile (pipelines, analytics, ML)

Same method, same engine, same phases. This profile says what changes when the element is data.

## When it pays off (and when it doesn't)

Measured on a dbt-style pipeline and an ML lifecycle: the method found, by itself, ordering defects nobody planted
(a day marked final too early, a backfill stuck after a crash, missed runs never recovered, a stale model promoted by a
late callback). It did **not** find defects in the computation itself (timezone bucketing, aggregation, train/serve
skew) unless the test data hit them. So:

| Part of the system | Use the method for | Use other tests for |
|---|---|---|
| Orchestration: scheduler, retries, backfill, catch-up | yes — machines, interactions, model, conformance | — |
| Sources: late, duplicated, lost, corrected data | yes — the source contract as guards | — |
| Status shown to readers: final / provisional / stale | yes — "metric is the screen" | — |
| SQL transformations, aggregations, units, timezones | conformance **with boundary data** | data tests (dbt tests, reconciliation queries) |
| ML lifecycle: training callbacks, gate, registry, rollback | yes | — |
| ML correctness: features, leakage, metrics, drift thresholds | no | see `ml-and-out-of-scope.md` |

## What changes, phase by phase

| Phase | Data specifics | Read |
|---|---|---|
| 0. Adoption | `$SM init --data` adds machine templates (partition, run, backfill, source, dashboard, model version) and pre-filled interactions | `templates/data/README.md` |
| 1. Machines | the element is usually a **partition** (a day), a **run**, a **backfill** or a **model version**; cite SQL/YAML/JSON/DAG files with `file#symbol` | `sql-and-config.md` |
| 2. Flows | the person is the **reader** of a dashboard, report or prediction: what they see is a number plus a status | `metric-is-the-screen.md` |
| 3. Formal model | **time is a region** (the age of the day); the source's lateness bound is a **guard**; config values (catchup, lateness) are read from the project's files | `time-and-lateness.md` |
| 4. Reduction | screen = number + status; truth only where the screen claims finality | `metric-is-the-screen.md` |
| 5. Conformance | drive the real SQL with **boundary data** (`machines_driver.data`); choose where the SQL runs | `sql-and-config.md` |

## Examples

- `examples/data-sql/` — Python + SQL on sqlite. Boundary data finds a SQL bucketing by the UTC day; the fixed SQL matches.
- `examples/data-dbt-airflow/` — dbt models + an Airflow DAG. The schedule model is built from the DAG settings and finds that `catchup=False` leaves a day provisional forever; the dbt models run on sqlite in conformance.
