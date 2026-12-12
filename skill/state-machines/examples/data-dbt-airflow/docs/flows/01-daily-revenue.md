---
type: Flow
title: Daily revenue
description: What the reader of the daily revenue number sees as the day is built and closed.
---

# 01 — Daily revenue (dbt + Airflow)

#### REVENUE.DAILY — The analyst reads the day's revenue and knows whether it can still change
- **Goal:** every day ends "final" with the right number, even when the scheduler was down for a while.
- **Business rule:** local business day; each order counts once; the source delivers at most `lateness_days` late.
- **Path:** 01#1 → 01#3 → 01#4 · repeated delivery: 01#2 · scheduler down and back: 01#6 → 01#7
- **Must never happen:** a day that stays "provisional" forever; an order counted twice or on the wrong day.
- **End-to-end test:** `node conformance.ts`.
