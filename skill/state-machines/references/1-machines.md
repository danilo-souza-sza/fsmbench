# 1. Writing a machine from the code

Format: `docs/states/README.md`. Start with `$SM scaffold path/file#Type element-name` (frontmatter and states already filled in).
The metadata lives in the frontmatter (`type: State Machine`, `title`, `description`, `x-fsmbench-*`); after creating a file run `$SM index` — see `okf.md`.

## How to fill it in

1. **Follow the code, not the documentation.** Every claim carries a checked `file#symbol`. What you did not check: "not verified".
2. **State variables:** the real fields (status, dates, markers, external ids). The state is the relevant combination. Often the "state" is not a field: it is derived (e.g.: overdue = date in the past). Describe the condition.
3. **Fixed × transient states:** a transient state has a **declared deadline or end event**. A transient state with no end is a defect ("state with no exit") — note it.
4. **Output:** what each state **shows** (screen, text, button, report, operator panel) and **from which variable** the code decides it. Deciding the output from the wrong variable is the most common defect (e.g.: title "Pass activated" decided by "can edit?").
5. **Transitions:** one row per change, with a stable ID (`NN#id`), trigger (U/W/T/E/C), channel (S/A), condition, effect (what it writes and what it triggers), source and the test that covers it (or "no test").
   - Include the "nothing happens" transitions that matter (late event ignored, repeated event ignored): that is where races live. In the formal model they go in `ignoredIds`.
   - A removed transition stays marked "(removed on YYYY-MM-DD)"; never reuse the number.
6. **Completeness checks:** states with no exit, transient states with no deadline, transitions with no test, impossible combinations that the code accepts.
7. **Defects found:** type (race, state with no exit, wrongly decoded output, lost event, transition with no way back, invalid combination) + source + finding. A defect becomes a row in `docs/flows/FINDINGS.md`. **A fixed defect leaves the machine:** move its row to `docs/states/resolved/NN-name.md` (history, read only on demand; `check` does not follow citations there). The machine keeps only open defects and fixes with a declared residue — it describes the current behavior, not how it got there.

## Python

- `x-fsmbench-code-states` accepts `module.py#Enum` (counts the **value** of each member; `auto()` counts the name), `module.py#Alias` (`Literal[...]`) and `module.py#Class.field` (`field: Literal[...]`).
- Citations: `module.py#function`, `module.py#Class.method`, routes `app.py#POST /api/x`.

## Exit gate

`$SM check` with no problems (code state missing from the table, broken citation, `[okf]` frontmatter or stale index).
