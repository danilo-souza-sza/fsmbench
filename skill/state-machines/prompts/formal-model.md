# Brief: formalize a domain (phase 3 + 5)

Repository: <path>. Read the skill: `references/3-formal-model.md` and `references/5-conformance.md`. Machines of the domain: <files>.

Deliver, without touching the production code:
1. `<folder>/model.ts`: regions, transitions with the machines' `ids`, `observe` separating screen and truth, invariants from the flows' "must never happen"; header with the simplifications.
2. Small scenarios for `explore` with loss and duplication; shortest counterexamples for each broken invariant.
3. Conformance: driver (TS in the same process or Python via `machines_driver`), fakes of the external systems controlled by the script, code → model translation; run with no faults, then with duplication, then with loss.
4. Report: numbers (states explored, configurations), violations with the path, divergences classified (model error or code error), known defects as `it.fails` or `known` with the minimal script.

Cite `file#symbol` in every claim. A divergence without a classification does not count as a finding.
