"""Airflow DAG (kit example; it is cited and checked as text, not executed — Airflow is not installed here).

Each daily run loads the orders and rebuilds the last `lateness_days + 1` business days with dbt, then marks each day
final once the source can no longer deliver late data for it.
"""
from datetime import datetime, timedelta
from typing import Literal

from airflow import DAG
from airflow.decorators import task
from airflow.operators.bash import BashOperator
from airflow.operators.python import PythonOperator

DayStatus = Literal["no data", "provisional", "final"]
LATENESS_DAYS = 2


def load(**context):
    ...  # copies the source's new deliveries into raw_orders


@task
def mark_status(logical_date=None) -> dict[str, DayStatus]:
    """A day rebuilt by this run is final when it is at least LATENESS_DAYS old."""
    days = [logical_date.date() - timedelta(days=age) for age in range(LATENESS_DAYS + 1)]
    return {d.isoformat(): ("final" if (logical_date.date() - d).days >= LATENESS_DAYS else "provisional") for d in days}


with DAG(
    "daily_revenue",
    schedule="@daily",
    start_date=datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    default_args={"retries": 2, "retry_delay": timedelta(minutes=10)},
) as dag:
    load_orders = PythonOperator(task_id="load_orders", python_callable=load)
    dbt_run = BashOperator(task_id="dbt_run", bash_command="dbt run --select stg_orders daily_revenue")
    load_orders >> dbt_run >> mark_status()
