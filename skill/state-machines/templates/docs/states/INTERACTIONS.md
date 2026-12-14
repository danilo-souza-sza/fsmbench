---
type: Interaction Analysis
title: Interactions between elements
description: Channels between elements, the order analysis of each asynchronous channel and the invariants.
---

# Interactions between elements

## Channels

Every transition with **A** in its Channel column appears in the **Transitions** cell of one channel here, written in full as `NN#id` (no ranges such as `#4–#7`, no id without its machine number): that is how `fsmbench neighbors` and a search for the id find the channel of a transition.

| Id | Channel (event A × event B that compete) | Elements | Transitions (`NN#id`) | Source |
|---|---|---|---|---|

## Order analysis of each asynchronous channel

For each **A** channel, the four orders and the message that arrives without anyone having asked. Every cell with ⚠ becomes a defect in the machine or a finding in `../flows/FINDINGS.md`.

| Id | A and B | A before B | B before A | B never arrives | B arrives twice | B without A (nobody asked) | Defect |
|---|---|---|---|---|---|---|---|

## Invariants

| Id | Invariant (what cannot be broken) | Channels | Holds? | How it is guaranteed |
|---|---|---|---|---|
