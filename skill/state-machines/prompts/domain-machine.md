# Brief: write the machines of a domain (phase 1)

Repository: <path>. Mandatory format: `docs/states/README.md`. Start each machine with `$SM scaffold file#Type name`.
Elements of this domain (from the approved survey): <list>. Reserved numbering: <NN–MM>.

For each element write `docs/states/NN-element.md` with states (fixed/transient with an end), transitions with a stable ID, trigger, channel, condition, effect, **output** (what the person sees and from which variable the code decides it), source `file#symbol` and the test that covers it (or "no test"). Include the "nothing happens" transitions that matter (late or repeated event). List the defects found by type (race, state with no exit, wrongly decoded output, lost event, transition with no way back, invalid combination).

Do not edit FINDINGS or indexes (the coordinator merges them). Run `$SM check` and deliver: files written, the check output, list of defects with `file#symbol`.
