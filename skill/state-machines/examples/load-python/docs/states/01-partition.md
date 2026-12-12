---
type: State Machine
title: Daily load partition
description: One daily partition loaded from batches that the source delivers asynchronously.
x-fsmbench-domain: load
x-fsmbench-code-states: [load.py#PartitionState]
---

# 01 — Daily load partition

**Where it lives:** `load.py#Load` (in-memory state of the job). **Owner of the truth:** the destination table.
**Interacts with:** the source, which delivers the batches **asynchronously** (out of order, repeated, late or lost).

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
| `pending` | Fixed | Partition not loaded yet today | `job.starts` | "pending" |
| `loading` | Transient | Job running, waiting for batches 1 and 2 | last batch, failure | "loading" |
| `loaded` | Fixed | Both batches arrived; 20 rows | — | "loaded" |
| `failed` | Fixed | The job failed; waits for a retry | `job.starts` | "failed" |

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|
| 1 | `pending` → `loading` | `job.starts` | S | — | resets the rows; requests batches 1 and 2 from the source (A) | `load.py#Load.start` | `conformance.ts` |
| 2 | `failed` → `loading` | `job.starts` (retry) | S | — | overwrites from scratch and requests the batches again | `load.py#Load.start` | `conformance.ts` |
| 3 | `loading` → `failed` | `job.fails` | S | — | the rows already written stay (see FINDINGS) | `load.py#Load.fail` | `conformance.ts` |
| 4 | `loading` → `loading` | delivery `>source.batch.N` | A | batch N not received yet | +10 rows | `load.py#Load.receive_batch` | `conformance.ts` |
| 5 | `loading` → `loaded` | delivery of the last batch | A | the other batch has already arrived | complete: 20 rows | `load.py#Load.receive_batch` | `conformance.ts` |
| 6 | `pending`/`loaded`/`failed` → same | late batch | A | outside `loading` | ignored | `load.py#Load.receive_batch` | `conformance.ts` |
| 7 | `loading` → `loading` | repeated batch | A | batch N already received | **ignored** (deduplication) — the code does not do it (FINDINGS #1) | `load.py#Load.receive_batch` | `conformance.ts` |

## Invariants

- **I1:** a `loaded` partition has exactly 20 rows (each row counted once).
- **I2:** with nothing in flight, the partition does not stay `loading` (a lost batch cannot leave the load stuck).
