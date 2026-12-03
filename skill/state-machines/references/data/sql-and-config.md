# SQL, config and where the SQL runs

## Citations

`check` and `impact` cover data files too:

| Citation | Checks |
|---|---|
| `models/marts/daily_revenue.sql#revenue_cents` | the identifier exists (column, alias, CTE, table), outside comments, case-insensitive |
| `models/marts/daily_revenue.sql#daily_revenue` | a dbt model is named after its file |
| `models/schema.yml#models.daily_revenue.columns.order_day` | YAML key path; dbt list items match by `name:` |
| `dbt_project.yml#vars.lateness_days` | YAML key path |
| `schedule.json#jobs.load.retries` | JSON key path; arrays match by `name` or `id` |
| `dags/daily_revenue.py#catchup` | a DAG setting (keyword argument) |
| `dags/daily_revenue.py#load_orders` | an Airflow task id (`task_id="load_orders"`) or a TaskFlow `@task def` |
| `dags/daily_revenue.py#daily_revenue` | the DAG id (`DAG("daily_revenue", …)` or `dag_id=`) |

The SQL check is existence, not declaration: it tells you the column was renamed, not that it is computed right.

## Config is model input

Read the values that decide behavior from the project's own files inside the model (`catchup`, lateness, retries),
so changing the config changes what the explorer verifies. Cite them in the machine too.

## Where the SQL runs in conformance (pick per project)

1. **Local engine** (sqlite, DuckDB; or translate the dialect): fast and free; may differ from the warehouse exactly
   in date and timezone functions. Good default for generic SQL.
2. **A test dataset in the real warehouse:** the same SQL as production; slow and paid per script. Use for a few fixed
   scripts, not hundreds of random ones. Never production data; never write outside the test dataset. One driver
   only (or one dataset per driver): parallel drivers on a shared dataset race each other.
3. **Fake the SQL** and test only the orchestration (partition status, retries, backfill); cover the SQL with data
   tests (dbt tests, reconciliation queries). Cheapest; covers the part the method is strong at.

dbt without dbt: `examples/data-dbt-airflow/render_dbt.py` renders `{{ source() }}`, `{{ ref() }}` and `{{ var() }}`
with regexes and runs the models on sqlite. Keep models in that subset or switch to `dbt run` against a test target.

## Airflow

Airflow's own semantics (catch-up, retries, `max_active_runs`, sensors) are the external system: model them from the
DAG settings, do not try to conformance-test Airflow. What you do test is your code: the task callables, the SQL, and
the decisions they make (e.g. when a day becomes final).
