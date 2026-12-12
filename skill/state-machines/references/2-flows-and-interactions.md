# 2. Flows and interactions

## Flows (`docs/flows/NN-topic.md`)

Each flow file starts with the frontmatter `type: Flow`, `title`, `description` (interactions: `type: Interaction Analysis`); new file → `$SM index` — see `okf.md`.

The flow keeps **only what matters to the business and to the user**: goal, entry, business rule, what the person sees in each situation, what must never happen, end-to-end test. The mechanics stay in the machine; the flow points to it through the **Path** line (`01#1 → 01#3 · variation: 01#2`).

- "What the person sees": a table **situation × screen/text × button → destination**. List the starting situations that change the result (no account, on trial, subscriber, overdue, cancelled...).
- "Must never happen": verifiable business sentences (they become invariants of the model).
- Give every node a heading with an id in capitals and dots (`#### LOAD.DAILY — title`; sub-node `LOAD.DAILY.RETRY`): `$SM node LOAD.DAILY` then prints just that node, so nobody has to read the whole flow file.
- Every machine transition must be on some Path line or be marked internal (the machine's frontmatter list `x-fsmbench-internal-transitions: [id]`). `$SM check` flags it.

## Interactions (`docs/states/INTERACTIONS.md`)

**Keep it small enough to read in parts.** While the project has few channels, everything fits in `INTERACTIONS.md`. When it passes ~30 KB, turn it into an **index** (one table: section → file → machines → ids) and move the content to `docs/states/interactions/`, one file per subject: elements, channel legend, order analysis **per domain** (`3-NN-topic.md`), invariants, completeness, cross-machine defects. Ids (`A12`, `I4`) and section numbers never change, so "INTERACTIONS A12" keeps resolving through the index. A change opens only the part of its domain; to find an id, `grep -rn "A12" docs/states/interactions/`.

For **each asynchronous channel**, the four orders **plus one more situation**:

| A before B | B before A | B never arrives | B arrives twice | B without A (nobody asked) |
|---|---|---|---|---|

"B without A" is the message that arrives without the matching request: forged webhook, action taken directly in the external system's panel, redelivery from another day. "Impossible" is almost never true from the code's point of view: the guard has to exist and be tested (phase 5, `unsolicited`).

Questions that find defects:
- does the confirmation arrive **after** the cancellation? (order cancelled and charged)
- does the job run **twice at the same time**? (notice recorded without sending, inflated counter)
- does the data from the **previous attempt** arrive during the new one? (row counted twice)
- does the message **never arrive**? (state stuck with no deadline)
- does the message arrive **without anyone having asked**? (refund confirmation the system did not ask for)

Each ⚠ becomes a defect in the machine and a row in FINDINGS. Write the **invariant** that cannot be broken (e.g.: "each source row is counted exactly once").

## Exit gate

`$SM check` with no broken references and no transitions without a journey; the 4 orders + "B without A" filled in for each new A channel.
