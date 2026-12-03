"""Conformance driver for Python code (no dependencies).

The conformance test (TypeScript) drives the real Python code through a process, exchanging JSON line by line:

    {"cmd": "reset"}                    -> {"ok": true}
    {"cmd": "apply", "event": "x"}      -> {"ok": true}  or  {"ok": false, "error": "..."}
    {"cmd": "observe"}                  -> {"ok": true, "state": {"region": "STATE", ...}}
    {"cmd": "run", "events": [...]}     -> {"ok": true, "states": [...]}  (reset + apply/observe per event, one round trip)
    {"cmd": "quit"}                     -> (exits)

Events prefixed with ">" are deliveries of asynchronous messages (e.g. ">source.batch.1"); the TypeScript side
decides order, repetition and loss. The driver only executes what it receives and returns the abstract state.

Usage:

    from machines_driver import Driver

    d = Driver()

    @d.on_reset
    def reset(): ...

    @d.on("user.pays")
    def pays(): ...

    @d.on_observe
    def observe() -> dict[str, str]: ...

    if __name__ == "__main__":
        d.serve()
"""
from __future__ import annotations

import json
import sys
import traceback
from typing import Callable, Dict, IO, Optional

__all__ = ["Driver"]


class Driver:
    def __init__(self) -> None:
        self._handlers: Dict[str, Callable[[], None]] = {}
        self._prefix_handlers: Dict[str, Callable[[str], None]] = {}
        self._reset: Optional[Callable[[], None]] = None
        self._observe: Optional[Callable[[], Dict[str, str]]] = None

    def on(self, event: str) -> Callable[[Callable[[], None]], Callable[[], None]]:
        """Registers the handler of an exact event."""
        def deco(fn: Callable[[], None]) -> Callable[[], None]:
            self._handlers[event] = fn
            return fn
        return deco

    def on_prefix(self, prefix: str) -> Callable[[Callable[[str], None]], Callable[[str], None]]:
        """Registers the handler of a family of events (receives the full name), e.g. on_prefix(">source.batch.")."""
        def deco(fn: Callable[[str], None]) -> Callable[[str], None]:
            self._prefix_handlers[prefix] = fn
            return fn
        return deco

    def on_reset(self, fn: Callable[[], None]) -> Callable[[], None]:
        self._reset = fn
        return fn

    def on_observe(self, fn: Callable[[], Dict[str, str]]) -> Callable[[], Dict[str, str]]:
        self._observe = fn
        return fn

    def handle(self, msg: dict) -> Optional[dict]:
        cmd = msg.get("cmd")
        try:
            if cmd == "reset":
                if self._reset:
                    self._reset()
                return {"ok": True}
            if cmd == "apply":
                event = str(msg.get("event", ""))
                if event in self._handlers:
                    self._handlers[event]()
                    return {"ok": True}
                for prefix in sorted(self._prefix_handlers, key=len, reverse=True):
                    if event.startswith(prefix):
                        self._prefix_handlers[prefix](event)
                        return {"ok": True}
                return {"ok": False, "error": f"event without a handler in the driver: {event}"}
            if cmd == "observe":
                if not self._observe:
                    return {"ok": False, "error": "driver without on_observe"}
                state = self._observe()
                return {"ok": True, "state": {str(k): str(v) for k, v in state.items()}}
            if cmd == "run":  # whole script in one round trip: reset, then apply + observe per event
                if self._reset:
                    self._reset()
                states: list = []
                for event in msg.get("events", []):
                    reply = self.handle({"cmd": "apply", "event": event})
                    if not reply or not reply.get("ok"):
                        return {**(reply or {}), "ok": False, "states": states}
                    obs = self.handle({"cmd": "observe"})
                    if not obs or not obs.get("ok"):
                        return {**(obs or {}), "ok": False, "states": states}
                    states.append(obs["state"])
                return {"ok": True, "states": states}
            if cmd == "quit":
                return None
            return {"ok": False, "error": f"unknown command: {cmd}"}
        except Exception as exc:  # an error in the code under test becomes a reply, it does not bring the driver down
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}", "trace": traceback.format_exc(limit=5)}

    def serve(self, stdin: IO[str] = sys.stdin, stdout: IO[str] = sys.stdout) -> None:
        for line in stdin:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError as exc:
                stdout.write(json.dumps({"ok": False, "error": f"invalid JSON: {exc}"}) + "\n")
                stdout.flush()
                continue
            reply = self.handle(msg)
            if reply is None:
                return
            stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
            stdout.flush()
