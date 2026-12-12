---
type: Findings
title: Findings
description: Defects the method found in the example load.
---

# Findings of the example

| # | Finding | How it was found |
|---|---|---|
| 1 | Batch counted twice: repeated delivery from the source **or** a late batch from the previous attempt that arrives during the retry. Defect left on purpose (deduplication by batch is missing). | conformance: the random script with failure and retry found the second cause by itself |
| 2 | A lost batch leaves the partition stuck in "loading" (I2): a deadline with automatic retry is missing. | model checking with loss |
| 3 | A partition that fails in the middle keeps partial rows and the operator only sees "failed". | reduction: "same screen, different truth" |
