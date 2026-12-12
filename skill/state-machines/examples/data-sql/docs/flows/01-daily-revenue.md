---
type: Flow
title: Daily revenue
description: What the reader of the daily revenue number sees as the day is built and closed.
---

# 01 — Daily revenue on the dashboard

#### REVENUE.DAILY — The analyst reads the day's revenue and knows whether it can still change
- **Goal:** the number is right once it says "final"; before that it says "provisional".
- **Business rule:** a day belongs to the local business day (America/Sao_Paulo); each order counts once; the source delivers at most 2 days late.
- **Path:** 01#1 → 01#3 → 01#5 · repeated delivery: 01#2
- **What the person sees:**

| Situation | Screen |
|---|---|
| never run | "—" |
| run during the first 2 days | the number and "provisional" |
| run at age ≥ 2 | the number and "final" |

- **Must never happen:** a "final" number different from the sum of the local day's orders; an order counted twice; an order counted on the wrong day.
- **End-to-end test:** `node conformance.ts` (boundary orders from `make_edges.py`).
