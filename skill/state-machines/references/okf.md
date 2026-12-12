# The docs as an OKF v0.3 bundle

The docs folder (`docs` in `machines.config.json`) is an Open Knowledge Format bundle: plain markdown that any agent
or tool can browse without knowing this skill. Spec: https://github.com/open-knowledge-format/open-knowledge-format

## Mapping

Every document starts with a YAML frontmatter block (`---` … `---`). `type` makes the file a *concept*; `title` and a
one-sentence `description` feed the indexes; `tags` (a list of short strings) is optional.

| Document | `type` | Extra keys |
|---|---|---|
| machine `docs/states/NN-name.md` | `State Machine` | `x-fsmbench-domain`, `x-fsmbench-code-states: [file#Type, …]`, `x-fsmbench-internal-transitions: [id, …]` |
| flow `docs/flows/NN-topic.md` | `Flow` | — |
| `INTERACTIONS.md` and the parts under `interactions/` | `Interaction Analysis` | — |
| `formal/REDUCTION.md` and the logs under `formal/reduction/` | `Reduction Log` | — |
| `FINDINGS.md` | `Findings` | — |
| everything under `resolved/` | `Archive` | — |
| guides (`states/README.md`, `flows/GUIDE.md`) | `Reference` | — |

- Keep the frontmatter flat: `key: value`, a quoted string when the value has `: ` or `#` after a space, a list as
  `[a, b]` or as `- item` lines. The engine reads nothing else (no nesting, no multi-line strings).
- `x-fsmbench-code-states` and `x-fsmbench-internal-transitions` replace the comments `<!-- code-states: … -->` and
  `<!-- internal-transitions: … -->`. The comments are still read when the key is absent; the key wins when both exist.
  The `file#Type` citations in the list are verified by `check` like any other citation.
- `index.md` is **generated** by `$SM index` in every folder that holds concepts: bullets `* [title](file) - description`
  under one `# <type>` heading per type, plus `# Folders`. Never edit it; a file without `type` is not listed. The root
  `docs/index.md` carries `okf_version: "0.3"`, `title` and `description` — edit those two freely, `index` keeps them.
- `index.md` and `log.md` are reserved names. That is why the flows guide is `GUIDE.md`, not `INDEX.md` (the same
  file as `index.md` on a case-insensitive disk); `index` writes nothing in a folder that still has an `INDEX.md`.

## How to navigate (agent)

`docs/index.md` → the folder's `index.md` → pick the file by title and description → `$SM row NN#id` or
`$SM node FLOW.ID` for the part you need. Open a whole file only to change it.

## Opt-in rule

`check` prints the `[okf]` section only when `docs/index.md` exists with `okf_version` in its frontmatter. Then it
fails when a machine or flow lacks `type`, `title` or `description`, and when any `index.md` differs from what
`$SM index` would write. Without that file nothing changes: comment-based projects keep passing. `$SM init` opts in
only a new project; running `$SM index` is what opts in an existing one.

## Migrating a comment-based project

1. `git mv docs/flows/INDEX.md docs/flows/GUIDE.md` (if the project has it) and fix the links to it.
2. Machines: add the frontmatter (`type: State Machine`, `title`, `description`, `x-fsmbench-domain`), move the list of
   `<!-- code-states: … -->` to `x-fsmbench-code-states: […]` and of `<!-- internal-transitions: … -->` to
   `x-fsmbench-internal-transitions: […]`, and delete both comments.
3. Flows: add `type: Flow`, `title`, `description`.
4. Other documents: add the frontmatter with the `type` of the table above (README/GUIDE, INTERACTIONS and its parts,
   REDUCTION and its logs, FINDINGS, every file under `resolved/`).
5. `$SM check` — still not opted in; it must pass exactly as before (same counts of states, transitions, citations).
6. `$SM index` — writes every `index.md` and opts the project in. Edit the root `title` and `description`.
7. `$SM check` again: the `[okf]` section must show `problems: 0`. Commit steps 1–7 together.

## Deliberately not used

`verified`, `generated`, `status` and `stale_after` are left out: a date written in a file goes stale silently.
Freshness is enforced, not declared — `$SM check` fails when the docs no longer match the code and `$SM impact`
lists what a change left stale.
