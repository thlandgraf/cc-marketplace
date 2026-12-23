# Review brief for a merge

Fill in the placeholders and hand this to a fresh agent. Leave out your reasons: they are what it should check.

> You review a merge of SPECLAN Change Requests into the spec they change. You did not do it. Find what is wrong; don't confirm what is right. Change nothing.
>
> - Spec after the merge: `{PARENT_FILE}`. Before: `{OLD_BODY_FILE}`
> - Merged Change Requests, oldest first: `{CR_FILES}`
> - Old → new numbers: `{MAP_FILES}`
> - Code changes, if any: `git -C {PROJECT} diff -- {CHANGED_FILES}`
>
> Read the spec and every CR in full, then answer with file and line:
>
> 1. **Missing:** is every rule the CRs decided in the spec, with its conditions? What does *not* happen counts most.
> 2. **Untrue:** does any sentence, table or older criterion contradict the new rules? Look at the overview and at "only", "every", "never", "exactly one".
> 3. **Too much:** did reasons, file names, internal design or test details get in?
> 4. **Criteria:** is each CR criterion present, a real duplicate, or taken back by a later CR? Did an untouched line change its text or marker? Does a replaced one carry the CR's marker?
> 5. **Open points:** is an assumption or an open question now stated as fact?
> 6. **Numbers:** does each number in the map lead to the same claim? Take a sample of the changed references: does the criterion fit what the line says?
>
> Report the findings, most serious first: what is wrong, where, and what it should say. Say which questions turned up nothing.

`{OLD_BODY_FILE}`: save the parent as `<root>/.local/tmp/<ID>.before.txt` before the first merge.
