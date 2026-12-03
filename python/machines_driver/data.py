"""Boundary data for data-pipeline conformance (standard library only).

The conformance driver inserts these rows into the code under test and the model takes the *expected* answer from the
generator (e.g. the local business day of each event), so day-bucketing, timezone and unit bugs show up as divergences
instead of depending on whichever timestamps a random generator happened to produce.

    from machines_driver.data import edge_events, edge_amounts

    for e in edge_events(date(2026, 3, 8), "America/New_York"):
        insert(e.utc, amount_cents=...)      # code under test buckets e.utc
        expected[e.local_day] += 1           # the model / driver knows the right day
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

__all__ = ["EdgeEvent", "edge_events", "edge_amounts", "zone"]


@dataclass(frozen=True)
class EdgeEvent:
    utc: datetime        # instant, timezone-aware, in UTC
    local_day: date      # business day the event belongs to, in the business timezone
    label: str           # why this instant is an edge case


def zone(tz: str) -> ZoneInfo:
    """The business timezone; fails loudly when the system has no tz database (a silent UTC fallback hides bugs)."""
    try:
        return ZoneInfo(tz)
    except ZoneInfoNotFoundError as exc:  # pragma: no cover - depends on the machine
        raise RuntimeError(f"timezone {tz!r} not found: install the tz database (e.g. `pip install tzdata`)") from exc


def _local(day: date, t: time, tz: ZoneInfo, fold: int = 0) -> datetime:
    return datetime.combine(day, t, tzinfo=tz).replace(fold=fold)


def edge_events(day: date, tz: str) -> list[EdgeEvent]:
    """Deterministic instants around the edges of the local `day`, each with the local day it must be counted in.

    Covers: first and last second of the local day, the instant of UTC midnight (local and UTC days differ around it),
    one hour before and after local midnight, and, when `day` has a daylight-saving change, both sides of it.
    """
    z = zone(tz)
    out: list[EdgeEvent] = []

    def add(local: datetime, label: str) -> None:
        out.append(EdgeEvent(local.astimezone(timezone.utc), local.date(), label))

    add(_local(day, time(0, 0, 0), z), "first second of the local day")
    add(_local(day, time(23, 59, 59), z), "last second of the local day")
    add(_local(day, time(0, 59, 59), z), "first hour of the local day")
    add(_local(day, time(23, 0, 0), z), "last hour of the local day")
    utc_midnight = datetime.combine(day, time(0, 0), tzinfo=timezone.utc)
    for instant, label in ((utc_midnight, "UTC midnight at the start of the date"),
                           (utc_midnight + timedelta(days=1), "UTC midnight at the end of the date")):
        local = instant.astimezone(z)
        out.append(EdgeEvent(instant, local.date(), f"{label} (local {local:%Y-%m-%d %H:%M})"))
    # Daylight-saving change on this day: the repeated hour (fold) or the gap
    start, end = _local(day, time(0, 0), z), _local(day + timedelta(days=1), time(0, 0), z)
    if start.utcoffset() != end.utcoffset():
        for h in range(24):
            a, b = _local(day, time(h, 30), z, 0), _local(day, time(h, 30), z, 1)
            if a.utcoffset() != b.utcoffset():
                add(a, f"daylight-saving change, {h}:30 first occurrence")
                add(b, f"daylight-saving change, {h}:30 second occurrence")
    out.sort(key=lambda e: e.utc)
    return out


def edge_amounts() -> list[tuple[int, str]]:
    """Amounts as (cents, units text): zero, one cent, just below and at one unit, a round and an odd large value.

    A cents-vs-units bug multiplies the total by 100; a rounding bug shows on 1 and 99 cents.
    """
    return [(c, f"{c // 100}.{c % 100:02d}") for c in (0, 1, 99, 100, 10_000, 12_345)]
