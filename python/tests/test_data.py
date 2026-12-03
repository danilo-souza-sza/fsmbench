import unittest
from datetime import date, timezone

from machines_driver.data import edge_amounts, edge_events


class EdgeDataTest(unittest.TestCase):
    def test_local_day_differs_from_utc_day_near_midnight(self):
        events = edge_events(date(2026, 12, 3), "America/Sao_Paulo")
        last = next(e for e in events if e.label == "last second of the local day")
        self.assertEqual(last.local_day, date(2026, 12, 3))
        self.assertEqual(last.utc.date(), date(2026, 12, 4))  # 23:59:59 -03:00 is already the next UTC day
        self.assertTrue(all(e.utc.tzinfo == timezone.utc for e in events))

    def test_daylight_saving_day_has_both_sides(self):
        fall_back = edge_events(date(2026, 11, 1), "America/New_York")
        labels = [e.label for e in fall_back]
        self.assertIn("daylight-saving change, 1:30 first occurrence", labels)
        self.assertIn("daylight-saving change, 1:30 second occurrence", labels)
        a, b = [e for e in fall_back if e.label.startswith("daylight-saving")]
        self.assertEqual((b.utc - a.utc).total_seconds(), 3600)
        self.assertEqual(a.local_day, b.local_day)

    def test_amounts(self):
        self.assertIn((99, "0.99"), edge_amounts())
        self.assertIn((12345, "123.45"), edge_amounts())

    def test_unknown_timezone_fails_loudly(self):
        with self.assertRaises(RuntimeError):
            edge_events(date(2026, 1, 1), "Mars/Olympus_Mons")


if __name__ == "__main__":
    unittest.main()
