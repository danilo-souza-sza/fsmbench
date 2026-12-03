import io
import json
import unittest

from machines_driver import Driver


def make_driver():
    d = Driver()
    state = {"load": "PENDING", "rows": 0}

    @d.on_reset
    def reset():
        state.update(load="PENDING", rows=0)

    @d.on("job.runs")
    def runs():
        state["load"] = "RUNNING"

    @d.on_prefix(">source.batch.")
    def batch(event):
        state["rows"] += int(event.rsplit(".", 1)[1])

    @d.on("fault.breaks")
    def breaks():
        raise RuntimeError("disk full")

    @d.on_observe
    def observe():
        return {"load": state["load"], "rows": state["rows"]}

    return d


class DriverTest(unittest.TestCase):
    def run_lines(self, *msgs):
        out = io.StringIO()
        make_driver().serve(io.StringIO("".join(json.dumps(m) + "\n" for m in msgs)), out)
        return [json.loads(line) for line in out.getvalue().splitlines()]

    def test_full_protocol(self):
        replies = self.run_lines(
            {"cmd": "reset"},
            {"cmd": "apply", "event": "job.runs"},
            {"cmd": "apply", "event": ">source.batch.3"},
            {"cmd": "observe"},
            {"cmd": "quit"},
            {"cmd": "observe"},  # nothing is answered after quit
        )
        self.assertEqual(replies[:3], [{"ok": True}] * 3)
        self.assertEqual(replies[3], {"ok": True, "state": {"load": "RUNNING", "rows": "3"}})
        self.assertEqual(len(replies), 4)

    def test_unhandled_event_and_exception_become_replies(self):
        replies = self.run_lines({"cmd": "apply", "event": "unknown"}, {"cmd": "apply", "event": "fault.breaks"}, {"cmd": "xyz"})
        self.assertFalse(replies[0]["ok"])
        self.assertIn("without a handler", replies[0]["error"])
        self.assertEqual(replies[1]["error"], "RuntimeError: disk full")
        self.assertIn("unknown command", replies[2]["error"])


class RunCommandTest(DriverTest):
    def test_run_whole_script(self):
        replies = self.run_lines({"cmd": "run", "events": ["job.runs", ">source.batch.2", ">source.batch.3"]})
        self.assertEqual(replies[0], {"ok": True, "states": [
            {"load": "RUNNING", "rows": "0"}, {"load": "RUNNING", "rows": "2"}, {"load": "RUNNING", "rows": "5"}]})

    def test_run_stops_at_the_failing_event_with_the_states_before_it(self):
        replies = self.run_lines({"cmd": "run", "events": ["job.runs", "fault.breaks", "job.runs"]})
        self.assertFalse(replies[0]["ok"])
        self.assertEqual(replies[0]["error"], "RuntimeError: disk full")
        self.assertEqual(replies[0]["states"], [{"load": "RUNNING", "rows": "0"}])


if __name__ == "__main__":
    unittest.main()
