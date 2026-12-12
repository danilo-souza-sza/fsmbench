---
type: Flow
title: Purchase
description: Paying for an order or giving up without being left charged.
---

# 01 — Purchase

#### PURCHASE — Pay or give up without being charged for nothing
- **Goal:** whoever pays gets the order; whoever cancels is not left charged.
- **Path:** 01#1 → 01#3 · gave up before paying: 01#2 · gave up during payment: 01#1 → 01#2 → 01#4
- **Must never happen:** cancelled with a charge.
