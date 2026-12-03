"""Conformance driver: model events → calls to the real pipeline (SQL runs on sqlite)."""
import json
from datetime import date, datetime, timezone
from pathlib import Path

from machines_driver import Driver

from make_edges import edges
from pipeline import Pipeline

EDGES = json.loads((Path(__file__).parent / "edges.json").read_text())
assert EDGES == edges(), "edges.json is stale: regenerate it with make_edges.py"
DAY = date.fromisoformat(EDGES["day"])

d = Driver()
p = Pipeline(DAY)


@d.on_reset
def reset() -> None:
    global p
    p = Pipeline(DAY)


@d.on("clock.tick")
def tick() -> None:
    p.tick()


@d.on("scheduler.runs")
def runs() -> None:
    p.run()


@d.on_prefix("source.delivers.")
def delivers(event: str) -> None:
    i = int(event.rsplit(".", 1)[1])
    e = EDGES["events"][i]
    p.land(f"order-{i}", datetime.strptime(e["utc"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc), e["cents"])


@d.on_observe
def observe() -> dict[str, str]:
    return p.dashboard()


if __name__ == "__main__":
    d.serve()
