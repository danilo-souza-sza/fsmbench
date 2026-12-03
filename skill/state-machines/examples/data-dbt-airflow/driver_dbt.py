"""Conformance driver for the dbt models: deliveries land in raw_orders, `dbt.run` rebuilds the models on sqlite."""
import json
import sqlite3
from pathlib import Path

from machines_driver import Driver

from make_edges import edges
from render_dbt import dbt_run

EDGES = json.loads((Path(__file__).parent / "edges.json").read_text())
assert EDGES == edges(), "edges.json is stale: regenerate it with make_edges.py"

d = Driver()
db = sqlite3.connect(":memory:")


@d.on_reset
def reset() -> None:
    global db
    db = sqlite3.connect(":memory:")
    db.execute("create table raw_orders (order_id text, ts_utc text, amount_cents integer)")
    db.execute("create table daily_revenue (order_day text, revenue_cents integer, orders integer)")


@d.on_prefix("source.delivers.")
def delivers(event: str) -> None:
    i = int(event.rsplit(".", 1)[1])
    e = EDGES["events"][i]
    db.execute("insert into raw_orders values (?, ?, ?)", (f"order-{i}", e["utc"], e["cents"]))


@d.on("dbt.run")
def run() -> None:
    dbt_run(db)


@d.on_observe
def observe() -> dict[str, str]:
    row = db.execute("select revenue_cents from daily_revenue where order_day = ?", (EDGES["day"],)).fetchone()
    return {"revenue": str(row[0] if row else 0)}


if __name__ == "__main__":
    d.serve()
