---
type: State Machine
title: Order
description: An order paid through a gateway that confirms the charge asynchronously.
x-fsmbench-domain: purchase
x-fsmbench-code-states: [order.ts#OrderStatus]
---

# 01 — Order

**Where it lives:** `order.ts#Order`. **Interacts with:** the gateway, which confirms the charge **asynchronously** (webhook).

## States

| State | Fixed/Transient | Definition | Deadline or end event | What the person sees |
|---|---|---|---|---|
| `open` | Fixed | Order created | pay, cancel | "awaiting payment" |
| `paying` | Transient | Charge requested, confirmation on its way | confirmation, cancel | "processing payment" |
| `paid` | Fixed | Charge confirmed | — | "paid" |
| `cancelled` | Transient | Cancelled; if the charge had already been requested, the confirmation can still arrive | confirmation | "cancelled" |
| `refunded` | Fixed | The confirmation arrived after the cancellation and was refunded | — | "cancelled — amount refunded" |

## Transitions

| # | From → To | Trigger | Channel | Condition | Effect | Source | Test |
|---|---|---|---|---|---|---|---|
| 1 | `open` → `paying` | person pays | S | — | requests the charge from the gateway (A) | `order.ts#Order.pay` | `order.test.ts › conformance` |
| 2 | `open`/`paying` → `cancelled` | person cancels | S | — | — | `order.ts#Order.cancel` | `order.test.ts › conformance` |
| 3 | `paying` → `paid` | confirmation | A | — | charged | `order.ts#Order.confirmation` | `order.test.ts › conformance` |
| 4 | `cancelled` → `refunded` | confirmation after the cancellation | A | — | refunds the charge | `order.ts#Order.confirmation` | `order.test.ts › conformance` |

## Invariants

- **I1:** a cancelled or refunded order is never charged.
