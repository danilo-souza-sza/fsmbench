# 0. Adoption in a new project

Goal: come out with the list of **elements**, grouped into **domains**, and the decision of **which domains to formalize** — approved by the person before writing the machines.

## Steps

1. **Configuration:** create `machines.config.json` (default: `docs/`, `docs/states`, `docs/flows`). Run `$SM init` (a new project starts as an OKF v0.3 bundle: frontmatter in every doc, generated `index.md`; a project that already has comment-based machines migrates with `okf.md`).
2. **Inventory of elements** (something with its own state, persistent or per session). Look, in this order, for:
   - state types in the code: unions of literals (`'pending' | 'paid'`), `enum`, `Enum`/`StrEnum`/`Literal` in Python, `status`/`state`/`phase` columns;
   - tables and collections with a status field, end dates (`expires_at`, `ends_at`) and markers (`processed_at`, `claimed`);
   - queues, webhooks, scheduled jobs, scheduled e-mails, browser caches;
   - in data: load control tables, partitions, input files, orchestrator runs.
3. **Channels:** for each pair of elements that talk to each other, note whether it is **S** (same request or transaction) or **A** (webhook, queue, job, another process, another device, data that arrives late).
4. **Domains:** group elements that change together (money, sign-up, upload, daily load...). Number the machines by domain (01–08 money, 09–12 access...), leaving room.
5. **What to formalize** (phase 3), by the criterion:
   - **pays off a lot:** external system with out-of-order asynchronous events — payment, webhook, queue, data source that redelivers, job with retry;
   - **pays off as a regression net:** local logic or short transactions;
   - **does not pay off:** screens without relevant state, texts.
6. **Present it to the person:** elements × domain × A channels × formalization proposal. Ask for approval before phase 1.

## Scale

Large project: one agent per domain (phase 1 in parallel), with the brief in `prompts/domain-machine.md`. See `7-orchestration.md`.
