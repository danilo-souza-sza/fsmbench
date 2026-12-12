# 7. Orchestration with several agents

Use it when the work covers several domains (adoption, general reduction, audit). For a single change, don't.

## How to split

- **One agent per domain**, in parallel, read-only when the goal is to survey or analyze. Writing to shared files (FINDINGS, the generated `index.md` — run `$SM index` once) stays with you, at the end, to avoid conflicts.
- A complete, self-contained brief (the agent does not see this conversation): goal, starting files, output format, what has already been ruled out, **"follow the code, not the documentation"**, **"cite file#symbol in every claim"**, **"be skeptical: only mark X if you saw the symbol"**. Templates in `prompts/`.
- Ask for structured output (table with class/verdict/risk) and a short verdict, so you can merge them without rereading everything.

## Distrust the reports

- An agent report is a claim, not proof. Before acting on a finding, check it in the code (one read or one test).
- An agent tends to confirm the brief's hypothesis: do not hand over your conclusion; hand over the code and the question.
- A claim without `file#symbol` counts as "not verified".
- When merging reports, look for contradictions between domains (the same data seen differently by two agents).

## Cost

Each agent reads large parts of the code: a survey of 5 domains costs hundreds of thousands of tokens. Prefer doing it yourself when there are few files. Once the models exist, questions about the domain become cheap: the model is a verifiable summary.
