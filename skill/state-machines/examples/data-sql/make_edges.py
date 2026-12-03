"""Writes edges.json: the boundary orders of the day, with the local day each one belongs to (the model's truth).

    PYTHONPATH=../../scripts/python python3 make_edges.py > edges.json
"""
import json
from datetime import date

from machines_driver.data import edge_amounts, edge_events

DAY, TZ = date(2026, 12, 3), "America/Sao_Paulo"


def edges() -> dict:
    amounts = [c for c, _ in edge_amounts() if c > 0]
    events = [{"utc": e.utc.strftime("%Y-%m-%d %H:%M:%S"), "local_day": e.local_day.isoformat(), "cents": amounts[i % len(amounts)], "label": e.label}
              for i, e in enumerate(edge_events(DAY, TZ))]
    return {"day": DAY.isoformat(), "tz": TZ, "events": events}


if __name__ == "__main__":
    print(json.dumps(edges(), indent=1))
