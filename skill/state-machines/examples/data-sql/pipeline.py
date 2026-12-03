"""Daily revenue for one business day, the way small data teams build it.

Raw orders land late (up to 2 days) and duplicated (at-least-once source). A daily run rebuilds the day with the SQL
model and publishes the number with a status. Kit example: real code under test, with ONE defect left on purpose
(see docs/FINDINGS.md after running `node conformance.ts`).
"""
from __future__ import annotations

import os
import sqlite3
from datetime import date, datetime, timedelta
from enum import Enum
from pathlib import Path

LATENESS_DAYS = 2
MODELS = Path(__file__).parent / "models"


class DayStatus(str, Enum):
    NO_DATA = "no data"
    PROVISIONAL = "provisional"
    FINAL = "final"


def show_cents(cents: int) -> str:
    return f"{cents // 100}.{cents % 100:02d}"


class Pipeline:
    def __init__(self, day: date) -> None:
        self.day = day
        self.as_of = day
        self.db = sqlite3.connect(":memory:")
        self.db.executescript((MODELS / "raw_orders.sql").read_text())
        self.published_cents = 0
        self.status = DayStatus.NO_DATA

    def land(self, order_id: str, ts_utc: datetime, amount_cents: int) -> None:
        """The source delivers an order (at least once: the same order may land twice)."""
        self.db.execute("insert into raw_orders values (?, ?, ?)", (order_id, ts_utc.strftime("%Y-%m-%d %H:%M:%S"), amount_cents))

    def tick(self) -> None:
        self.as_of += timedelta(days=1)

    def run(self) -> None:
        """Rebuilds the day; it is final once the source can no longer deliver late data for it."""
        sql = Path(os.environ.get("DAILY_REVENUE_SQL", MODELS / "daily_revenue.sql")).read_text()
        self.published_cents = self.db.execute(sql, {"day": self.day.isoformat()}).fetchone()[0]
        final = (self.as_of - self.day).days >= LATENESS_DAYS
        self.status = DayStatus.FINAL if final else DayStatus.PROVISIONAL

    def dashboard(self) -> dict[str, str]:
        """What the analyst sees: the number and its status."""
        shown = "—" if self.status is DayStatus.NO_DATA else show_cents(self.published_cents)
        return {"revenue": shown, "status": self.status.value}
