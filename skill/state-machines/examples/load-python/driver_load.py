"""Conformance driver for the load: translates the model's events into calls to the real code."""
from machines_driver import Driver

from load import SCREEN, Load

d = Driver()
load = Load()


@d.on_reset
def reset() -> None:
    global load
    load = Load()


@d.on("job.starts")
def starts() -> None:
    load.start()


@d.on("job.fails")
def fails() -> None:
    load.fail()


@d.on_prefix(">source.batch.")
def batch(event: str) -> None:
    load.receive_batch(int(event.rsplit(".", 1)[1]))


@d.on_observe
def observe() -> dict[str, str]:
    return {"state": SCREEN[load.state], "rows": str(load.rows)}


if __name__ == "__main__":
    d.serve()
