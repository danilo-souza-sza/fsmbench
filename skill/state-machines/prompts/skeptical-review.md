# Brief: skeptical review before production

Repository: <path>. READ-ONLY. Review the commits <list> (`git show <commit>`), which touch <topic>.

Look, with concrete proof (file and line, or a test you run), in this order, for: a bug that changes what the person sees or the money; an unintended regression (compare with `git show <commit>~1:<file>`); a situation × action combination not covered (list the relevant starting situations); text on the screen; tests that pass for the wrong reason.
For each suspicion, try to knock it down yourself before reporting: only report what survives. Do not propose cosmetic refactoring.
Deliver: findings (severity, scenario, file:line, why it is real) and one verdict line: "can go to production" or "does not go until X is fixed".
