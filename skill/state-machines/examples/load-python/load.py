"""Daily load of a partition from a source that delivers the batches asynchronously.

Kit example: real (Python) code under test. It has ONE defect left on purpose to show that the method catches it:
a repeated delivery of the same batch is counted twice (it doesn't deduplicate by batch number).
"""
from __future__ import annotations

from enum import Enum

ROWS_PER_BATCH = 10
BATCHES = (1, 2)


class PartitionState(str, Enum):
    PENDING = "pending"
    LOADING = "loading"
    LOADED = "loaded"
    FAILED = "failed"


# What the operator sees on the dashboard for each state
SCREEN = {
    PartitionState.PENDING: "pending",
    PartitionState.LOADING: "loading",
    PartitionState.LOADED: "loaded",
    PartitionState.FAILED: "failed",
}


class Load:
    def __init__(self) -> None:
        self.state = PartitionState.PENDING
        self.rows = 0
        self.received: set[int] = set()

    def start(self) -> None:
        """Starts (or restarts after a failure): the partition is overwritten from scratch and the source sends the batches."""
        if self.state in (PartitionState.PENDING, PartitionState.FAILED):
            self.state = PartitionState.LOADING
            self.rows = 0
            self.received = set()

    def fail(self) -> None:
        if self.state is PartitionState.LOADING:
            self.state = PartitionState.FAILED

    def receive_batch(self, number: int) -> None:
        """A batch arriving outside a load (late, after a failure) is ignored."""
        if self.state is not PartitionState.LOADING:
            return
        # DEFECT ON PURPOSE: should ignore `number in self.received` (a repeated delivery counts twice)
        self.rows += ROWS_PER_BATCH
        self.received.add(number)
        if self.received == set(BATCHES):
            self.state = PartitionState.LOADED
