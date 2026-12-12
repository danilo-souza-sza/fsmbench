---
type: Findings
title: Findings
description: Defects the method found in the example dbt models and Airflow DAG.
---

# Findings of the example

| # | Finding | How it was found |
|---|---|---|
| 1 | With `catchup=False` in the DAG, a run missed while the scheduler was down is never run: the day stays "provisional" forever (I2). Left on purpose; the fix is `catchup=True` (with `max_active_runs=1`, the catch-up runs one at a time). | model checking of the schedule model built from the DAG settings: `clock.tick → scheduler.fails → clock.tick → clock.tick → scheduler.recovers` |
