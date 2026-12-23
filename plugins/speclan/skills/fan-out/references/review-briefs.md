# Review briefs for a fan-out

Fill in the placeholders and hand the brief to a fresh agent. Leave out your reasons: they are what it should check.

## 1. The plan (always, before anything is written)

> You review a plan that splits a SPECLAN spec into several. Nothing is written yet, and you did not make the plan. Find what is wrong. Change nothing.
>
> - Source: `{SOURCE_FILE}`, its ancestors, and the open Change Requests next to it
> - Plan: `{PLAN_FILE}` and the bodies it names
> - The user's wishes: {WISHES}
>
> Answer with criterion numbers and file names:
>
> 1. **Cut:** does each spec hold one concern a domain expert would name? Is a criterion in the wrong one? Is a spec really two, or too small to stand alone?
> 2. **Place:** is each spec a part of what its parent describes, on the same level as its siblings?
> 3. **Nothing lost, nothing changed:** is every criterion and every rule of the source in exactly one body, word for word, with its marker?
> 4. **Text:** did each paragraph go with the criteria it explains? Does a new sentence state a rule the source does not have?
> 5. **Change Requests:** does each go where the criteria are that it changes?
> 6. **Reads as a spec:** does a body talk about the split instead of the product? Can it be understood with its ancestors alone?
>
> Report the findings, most serious first, with what the plan should say instead. Say which questions turned up nothing.

## 2. The result (when code was changed)

> You review a finished split of the SPECLAN spec `{SOURCE}`. You did not do it. Find what is wrong. Change nothing.
>
> - Source before: `{OLD_SOURCE_FILE}`. New specs: `{SPEC_FILES}`
> - Old → new numbers: `{MAP_FILE}`. This is a claim to check, not a proof.
> - Code changes: `git -C {PROJECT} diff -- {CHANGED_FILES}`
>
> 1. Compare by text: is every old criterion in exactly one new list, unchanged, and does the map lead to it?
> 2. Read every changed reference, or a sample of at least 30: does the criterion fit what the line says?
> 3. Do renamed test files test what their new name says? Does anything still use the old name?
> 4. Did anything change that a program uses at run time?
> 5. Read two of the new specs as a stranger would: do they stand on their own? Is a rule stated twice?
>
> Report the findings with file and line, most serious first.

`{OLD_SOURCE_FILE}`: save the source as `<root>/.local/fan-out/<source>/before.txt` in Step 1.
