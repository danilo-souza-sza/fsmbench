---
type: Findings
title: Findings
description: Defects the method found in the example SQL pipeline.
---

# Findings of the example

| # | Finding | How it was found |
|---|---|---|
| 1 | Orders near midnight are counted on the wrong day: the SQL buckets by the **UTC** date (`date(ts_utc)`), not the local business day. An order at 23:00 local goes to the next day; one at 21:00 local of the previous day comes in. Defect left on purpose; the fix is `models/daily_revenue_fixed.sql`. | conformance with boundary data (`machines_driver.data.edge_events`): the model takes each order's local day from the generator, so the divergence shows up as soon as an edge order lands and the day runs |
