# Brief: reduction of a domain and verdict (phase 4)

Repository: <path>. READ-ONLY. Read the skill's `references/4-reduction-verdict.md`.
Run `$SM reduce <domain>` (or `reduceSlice` with the slices from <file>); if needed, create new slices in a temporary file outside the repository.

For EACH merge, irrelevant region and "same screen, different truth", look at the REAL CODE and answer in a table:
| # | merge/region | exists in the code? (`file#symbol`) | proposed simplification (what goes away) | does the person see a difference? | stored data affected / migration | risk | class (simplify / model/doc only / model gap / trap / slice artifact / defect) |

Look for who **reads** each distinction before proposing a merge (trap = data that supports something else). Confirm artifacts by widening the slice. Deliver the numbers (configurations → classes per slice) and at most 10 lines of verdict with a suggested order. Be skeptical: "code" only if you saw the symbol.
