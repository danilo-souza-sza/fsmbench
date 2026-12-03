# Pitfalls (mistakes that have already cost a lot)

1. **A note at the top instead of rewriting.** The behavior changed and someone only added "Updated on…" above a flow that still describes the old one. Rewrite the whole node and search for the old text in all the documentation.
2. **Citing by line number.** It goes stale with every edit; once it forced hundreds of citations to be readjusted. Always `file#symbol`.
3. **Merging in the code what the screen does not tell apart, without checking who reads the data.** The date of an expired pass supported the free export window; a "cancelled" record supported the forwarding of late webhooks. A merge like that is a trap.
4. **Concluding "there is no intermediate state" from the reduction.** It does not see points with a message in flight. Make the slice with the deliveries as external events.
5. **Taking a test timeout for a defect (or the reverse).** Exhaustive tests get slow with everything in parallel; isolate before concluding.
6. **Thinking "no repetition" is enough.** On a retry, the late message from the previous attempt arrives along with the new one: it is a disguised duplication. Conformance with failure + retry finds it by itself.
7. **Fixing by creating another problem.** E.g.: a guard that sends the image to storage but stores only the link — the trash does not find the file and the charged space never comes back. After fixing, ask: who reads what I stored (deletion, quota, export, PDF)?
8. **`git add -A` picking up a file from other work in progress** (another agent in the same folder). Add explicit paths.
9. **A test that passes for the wrong reason.** A new test must fail on the old code: check it by temporarily swapping the file.
10. **A badly phrased question to the person.** "Does admin count as a subscriber?" mixed access and billing, two different concepts. Separate the concepts before asking.
11. **A test fixture with a detail the real code does not have** (e.g.: unsigned link, local URL format) makes the test pass or fail for no reason. Use the production format.
12. **Testing only what the model emits.** Random scripts never deliver a message nobody asked for; the guard for a forged webhook or an action taken in the external panel was left untested. Use `unsolicited` and a fixed script.
13. **Screen = state name.** With `observe` returning the state name as the screen, the reduction has no way to merge anything and "no merge" means nothing. The screen is the text the person sees.
14. **"B before A: impossible".** From the code's point of view it almost never is: the message can arrive without a request. Use the fifth column (B without A).
15. **Model copied from the code.** With the defect inside the model, conformance passes and the defect disappears. The model is the rule; conformance shows where the code differs.
16. **Stale alphabet after changing the model.** A new external event left out of the scenarios = explorer and conformance green without visiting the new state. Update the alphabet along with it.
17. **"No merge" with fewer classes than configurations.** Read "pairs in the same class" from `reduce` before recording the verdict.
