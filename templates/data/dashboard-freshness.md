---
type: State Machine
title: Dashboard freshness (template)
description: Template machine for what the reader of a dashboard or report sees.
tags: [template, data]
---

# NN — Dashboard freshness: (dashboard / report)

What the reader sees is the **screen**: the number and its status label. The truth is the number that would be right
(see `references/data/metric-is-the-screen.md` in the skill).

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
| `fresh` | Fixed | refreshed after the last partition change | partition change | number, "updated at …" |
| `stale` | Transient | a partition changed after the last refresh | refresh (deadline?) | the old number — **with or without a warning?** |
| `broken` | Transient | refresh failed | next refresh / alert | ? |

## Must never happen (candidates)

- "final" next to a number that can still change.
- The same screen for "no sales" and "the load failed".
- "updated at" showing the refresh time when the data is older.
