# Rules for AI agents: state machines and flows

## Elements, states, machines and flows — mandatory cycle in every behavior change

`$SM` = `node <state-machines skill folder>/scripts/fsmbench.mjs` (e.g.: `.agents/skills/state-machines` or `~/.claude/skills/state-machines`).

0. **Choose the depth first:** asynchronous external system, time or money → full path (formal model + conformance, starting from `$SM scaffold-formal`); otherwise the light path (machine, flow, `check`, one test per transition and per "arrives twice"). See the skill's step 0.
1. **Design before code:** identify the affected elements in the machines (`docs/states/`), or create the machine of a new element in the format of `docs/states/README.md`. Draw the new or changed states and transitions (new ID `NN#id`, trigger, channel **S** or **A**, condition, effect, what the person sees). With an **A** channel, do the analysis of the 4 orders and of the unsolicited message in `INTERACTIONS.md` (A before B, B before A, B never arrives, B arrives twice, B without A) and write the invariant that cannot be broken. Adjust the flow's **Path**.
2. **Simplify before coding:** created or changed a machine → run the reduction (`$SM reduce <domain>` with a formal model; by hand for the others) and record the verdict for each merge in `docs/states/formal/REDUCTION.md` (simplify / model/doc only / model gap / trap). "Same screen, different truth" is a defect → `docs/flows/FINDINGS.md`.
3. **Only then write the code, from the reduced machine and the flow**, with one test per new transition and one test of the situation × action combination that matters.
4. **Update in the same commit, in full:** mechanics → machine; what the person sees, rule or sequence → flow. Rewrite the text (an "updated" note is not enough). Run `$SM impact <base>` and `$SM check` until they are clean. A fixed defect moves from the machine to `docs/states/resolved/`, and a fixed finding to `docs/flows/resolved/FINDINGS.md`.
   - **Read little:** `impact` lists the touched transitions one per line; `$SM row 01#3` prints just that row and `$SM node LOAD.DAILY` just that flow node. Open a whole machine only to add or change a state or transition, and only the part of `docs/states/interactions/` of your domain.
5. **Divergence between flow, business rule and code:** do not choose on your own — record it in `FINDINGS.md` and ask.
6. **A domain with a formal model changed:** update the model and the function that translates the code to it, and run conformance. New divergence: decide whether the error is in the model or in the code; a known defect not fixed now becomes `it.fails` or `known` (which fails when the defect disappears — then it becomes a normal test).
7. **Proportionality:** a text, style or layout tweak that does not change state, transition, rule or destination skips the full cycle — just check with `impact` that no flow describes the changed text.
