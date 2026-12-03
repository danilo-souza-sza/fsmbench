"""Runs this dbt project's models on sqlite, for conformance (no dbt install).

Shortcut: renders only `{{ source() }}`, `{{ ref() }}` and `{{ var() }}` with regexes; models must stay in that subset
and in SQL that sqlite also runs. Upgrade to `dbt run` against a test target when the models need more Jinja.
"""
from __future__ import annotations

import re
import sqlite3
from pathlib import Path

ROOT = Path(__file__).parent
ORDER = ["models/staging/stg_orders.sql", "models/marts/daily_revenue.sql"]


def project_vars() -> dict[str, str]:
    text = (ROOT / "dbt_project.yml").read_text()
    block = text.split("vars:", 1)[1]
    return {k: v.strip().strip('"') for k, v in re.findall(r"^\s+(\w+):\s*(.+)$", block, re.M)}


def render(sql: str, vars_: dict[str, str]) -> str:
    sql = re.sub(r"\{\{\s*source\(\s*'\w+'\s*,\s*'(\w+)'\s*\)\s*\}\}", r"\1", sql)
    sql = re.sub(r"\{\{\s*ref\(\s*'(\w+)'\s*\)\s*\}\}", r"\1", sql)
    sql = re.sub(r"\{\{\s*var\(\s*[\"'](\w+)[\"']\s*\)\s*\}\}", lambda m: vars_[m.group(1)], sql)
    if "{{" in sql or "{%" in sql:
        raise ValueError("unsupported Jinja in model (see the shortcut in render_dbt.py)")
    return sql


def dbt_run(db: sqlite3.Connection) -> None:
    vars_ = project_vars()
    for path in ORDER:
        name = Path(path).stem
        db.execute(f"drop table if exists {name}")
        db.execute(f"create table {name} as {render((ROOT / path).read_text(), vars_)}")
