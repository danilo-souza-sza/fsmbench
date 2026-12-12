---
type: Flow
title: Daily load
description: Loading one day of data, with failure, retry and late or repeated batches.
---

# 01 — Daily load

#### LOAD.DAILY — The day's partition ends up complete, only once
- **Goal:** the day's table has all the source rows, with nothing duplicated or lost.
- **Business rule:** each source row goes in exactly once; a failure starts over from scratch.
- **Path:** 01#1 → 01#4 → 01#5 · failure and retry: 01#3 → 01#2 · late batch: 01#6 · repeated batch: 01#7
- **What the operator sees:** "loaded" only with the 20 rows; "failed" with a retry button.
- **Must never happen:** row counted twice; load stuck in "loading" with nothing in flight.
