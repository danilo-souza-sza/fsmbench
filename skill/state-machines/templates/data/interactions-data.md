---
type: Interaction Analysis
title: Interactions of data channels (template)
description: Pre-filled order analysis for the usual asynchronous channels of a data pipeline.
---

# Interactions — data channels (pre-filled; keep the rows you have, answer each cell)

| Channel | A before B | B before A | B never arrives | B arrives twice | B without A (nobody asked) |
|---|---|---|---|---|---|
| source → partition (deliveries) | normal | event of tomorrow lands before today's run? | lost event: is there a replay? | duplicate: dedup key? | out-of-contract / corrected event |
| run → partition (publish) | normal | partition marked final before the data finished landing? | run never finishes: who notices? | two runs at once (retry + schedule, backfill + daily) | publish without a run (manual SQL)? |
| backfill ↔ daily run | backfill then daily | daily then backfill | backfill dies midway | two backfills of the same range | — |
| training → registry (callback) | normal | callback of an old run after a new one started | lost callback: run stuck "training"? | duplicate callback: promoted twice? | callback for an unknown run |
| drift monitor → registry (alert) | normal | alert during a promotion | alert never arrives | repeated alert: rolls back twice? | alert without real drift |
