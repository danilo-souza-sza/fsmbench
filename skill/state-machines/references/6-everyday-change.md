# 6. Everyday change (the cycle in an ordinary fix or feature)

1. `$SM impact <base>` (or, before changing, find the element's machine and flow). Read the Path, "what the person sees" and "must never happen". **Read little:** `impact` lists each touched transition as `NN#id  From → To · Trigger · Channel`; `$SM row 01#3 02#1` prints only those rows and `$SM node LOAD.DAILY` only that flow node. Before changing a transition, `$SM neighbors 01#3` lists what the docs link to it elsewhere: the transitions its row cites, the ones that cite it or share a `file#symbol` with it (other machines included), the flow nodes and the interaction rows; read those rows too. Open a whole machine or flow only to add or change a state, transition or node; open only the part of `interactions/` of your domain.
2. Does the **business rule** (what should happen) match the flow and the code? If not: FINDINGS + ask.
3. **Design in the machine:** new or changed transitions (new ID, never reused), channel, condition, effect, output. New A channel → 4 orders + "B without A".
4. **Reduce** (phase 4) and record the verdict.
5. **Formalized domain:** adjust the model and the translation; run the explorer and conformance.
6. **Write the code from the reduced machine**, with one test per new transition and one test of the situation × action combination that failed (the test must fail on the old code — check it).
7. **Update in the same commit:** machine (mechanics), flow (what the person sees; rewrite the text), FINDINGS (✅ with date and test, then the row moves to `docs/flows/resolved/FINDINGS.md` keeping its number; the defect row moves from the machine to `docs/states/resolved/NN-name.md`), business rules if they changed. Search for the old text in all the documentation and fix each occurrence.
8. `$SM impact <base>` with no stale citation, `$SM check` with no problems, project tests green.

## Commits

- Design (machine, flow, interactions, reduction) and code can go in separate commits. In the design commit, the Source and Test columns of a transition with no code yet stay `(to be created)` — `check` only verifies citations in the `file#symbol` format. Machine of a **new** element: leave `x-fsmbench-code-states` out of its frontmatter (it points to a type that does not exist yet and `check` fails); the key goes into the code commit. Existing machine with a new state not yet coded: `check` only warns (⚠ states in the machine that no listed type declares) — expected until the code commit, a problem after it.
- The machine and flow of a given behavior change go in the same commit as the code that implements it, or before it — never after.
- Domain with a formal model: the **model** goes in the design commit (the reduction needs it); the **conformance** with the new event (alphabet, driver) goes with the code. Between the two commits, the old conformance stays green without visiting the new state — that is expected, it is not proof.
- `impact` exits with code 1 when there is a stale citation. It works per file: changing a file lists all the transitions that cite it. Read the list and focus on the transitions you touched.

## Proportionality

Text, translation, style or layout that **does not change** state, transition, rule or destination: it is enough to check with `impact` that no flow describes the changed text. When in doubt whether it changes behavior, treat it as if it did.

## Before going to production (large or money-related change)

Skeptical review by another agent, without your conclusions (`prompts/skeptical-review.md`), and the full mode of the domain's formal tests.
