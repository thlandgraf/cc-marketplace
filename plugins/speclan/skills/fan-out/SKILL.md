---
name: fan-out
description: >-
  Splits a SPECLAN feature or requirement that has outgrown its level into
  focused sub-features or requirements. Moves text and acceptance criteria
  unchanged and, with --update-codebase, the references in code and tests.
argument-hint: "<F-/R-####> [wishes…] [--plan-only] [--update-codebase]"
disable-model-invocation: true
allowed-tools:
  - Read
  - Glob
  - Grep
---

# Fan Out a Spec

**Arguments:** $ARGUMENTS

A fan-out changes the place of agreed rules, never the rules. Afterwards each spec holds one concern that a person can judge, build and test alone. Read `${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/SKILL.md` first; its operating rules apply (one helper step per Bash call, absolute paths, body files in `<root>/.local/tmp/`).

- **`--plan-only`** stops after Step 5.
- **`--update-codebase`** also allows changing references in code and tests. Without it, nothing outside the spec tree changes.
- Everything else in the arguments is a **wish**: how to group, names, how many specs, what stays. Follow it unless the spec's content speaks against it, then say why. Never drop one silently.

One spec per run. Without an ID, ask; you may name the specs with the most criteria. Never commit.

## What a run can create

| Source | New specs | The source |
|---|---|---|
| **Feature** | sub-features under it, each with its own requirements if it holds several behaviours; requirements directly under it; or features beside it | stays, with its ID, status and the overview |
| **Requirement** | requirements beside it; or a new sub-feature that holds the concern, and requirements in it | **always stays alive**, with its ID and its main concern; it moves into the new sub-feature if there is one |

That is one new level per run, plus requirements inside new sub-features. For more depth, run it again on a new spec. No Change Request is needed, not even on a locked spec, because no rule changes.

## Step 1: Is it worth splitting?

Read the source in full, its ancestors, siblings and children, and its open Change Requests. Refuse a deprecated spec. Keep a copy of the source in `<root>/.local/fan-out/<source>/before.txt` (`.txt`, so that nothing takes it for a spec).

If a `plan.json` from an earlier run is there, compare its criteria with the source. If nothing changed, show the cut and ask whether to use it; then go on with Step 6. Length is a hint, not a reason: a long list about one behaviour stays together. If you find only one concern, say so and stop.

If the spec has open questions or contradicts another one, name them with your recommendation. A fan-out moves an open point along unchanged; it doesn't decide it.

## Step 2: Look at the code

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/criteria-refs.mjs" find --ids <source> --root <spec root> --repo <project>
```

The references show which criteria are built and tested together. A test suite named after a concern is the strongest sign for a cut. Without code or references, go by the criteria themselves.

## Step 3: Cut

Read `references/cutting.md`. Decide for every criterion, every paragraph and every open Change Request where it goes. Every criterion goes to exactly one place, with its text and marker unchanged.

**Numbers:** each new spec counts from AC1. What stays in the source is numbered anew only if no code cites the source or `--update-codebase` is given; otherwise it keeps its numbers, gaps included.

**Order:** new specs get ascending IDs in the order you list them, and trees show them in that order. List them as a user meets them.

## Step 4: Ask before writing

Show the cut as a table: new spec, type, place, number of criteria, Change Requests; what stays in the source; which wishes you followed and which not. Say how many references in the code will be outdated without `--update-codebase`. Ask whether to go on, and change the cut until the user agrees.

## Step 5: Write and review the plan

Write the bodies to `<root>/.local/fan-out/<source>/<key>.md` and the plan to `<root>/.local/fan-out/<source>/plan.json`:

```json
{
  "source": "R-1234",
  "sourceBody": "/abs/…/source.md",
  "newParent": { "title": "Appointment Booking", "body": "/abs/…/parent.md" },
  "specs": [
    { "key": "a", "type": "requirement", "parent": "newParent", "title": "Free Slots", "body": "/abs/…/a.md" }
  ],
  "criteria": { "1": { "to": "source", "as": 1 }, "2": { "to": "a", "as": 1 } },
  "changeRequests": { "CR-0042": "a" }
}
```

- `newParent` only for a requirement that moves into a new sub-feature; leave it out otherwise. `parent` is `source`, `parent` (beside the source), `newParent` or the key of a new sub-feature listed before it.
- `criteria` lists every number of the source once. In a list without labels the position is the number. If only some have labels, add the missing ones to the source first (allowed on locked specs).
- Bodies are complete specs (`speclan-format` → `references/writing-guide.md`), and `sourceBody` is everything that stays. Link with `{{a}}`, `{{source}}`, `{{parent}}`, `{{newParent}}`; the helper turns them into links. Bodies have no frontmatter, start with `# Title`, and each has a `## Acceptance Criteria` list. Write other relative links as they are in the source today; the helper adjusts them.
- `changeRequests` lists the open ones that move. The others stay with the source.
- **Each spec describes the product, not the split:** no "split from", no history. Its overview says what the concern is and, where one hands over to another, names that spec in the sentence. The overview above introduces the specs below it.

Then have the plan reviewed: start a fresh `general-purpose` agent with the first brief in `references/review-briefs.md`. If a finding changes the cut, ask the user again.

With `--plan-only`, stop here and name the plan file.

## Step 6: Fan out

Only the helper splits. Never build the split by hand with Write or Edit, and never with `render-new`: criteria would be lost or stated twice.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" fan-out --plan <plan.json> --by 'claude-code/<model>' --user-instructed --dry-run
```

Read the result in full, then run it without `--dry-run`. IDs in a dry run are provisional.

- A refusal names the rule: correct the plan, never the check. `CRITERIA_INVALID` lists every problem in `context.problems`.
- `HUMAN_REVIEW_REQUIRED`: the project wants a person to decide this. Stop and ask the user.
- Save `data.map` to `<root>/.local/fan-out/<source>/map.json` and rename `plan.json` to `plan.applied.json`.
- The helper has corrected links and citations in other specs (`specRefs.changed`). Tell the user every entry of `specRefs.reported` and `warnings`. `unclear` (such as `AC1–AC3`) and `not-a-spec`: correct it with one Edit where the meaning is plain; if the write guard refuses, report it. `frozen`: leave it.

## Step 7: References in the code

**Without `--update-codebase`:** change nothing. Report the references that now name a criterion the source no longer holds, by file, and that they can be moved later by running Step 7 with the saved map: "`/speclan:fan-out <source> --update-codebase`, only the references". When the command is typed that way and a `map.json` exists that was not applied yet, do only this step.

**With it:** follow `${CLAUDE_PLUGIN_ROOT}/skills/merge-cr/SKILL.md` → Step 6 with this map. A plain mention of the source stays as it is, because the source is still alive. After writing, rename the map to `map.applied.json`, so that it is never used twice.

## Step 8: Check and review

- Run the tree checker (`${CLAUDE_PLUGIN_ROOT}/skills/check-speclan-tree/scripts/check-tree.mjs --json <root>`) and compare with the findings from before.
- If code was changed: start a fresh agent with the second brief in `references/review-briefs.md`, and run the tests in the changed files.
- Otherwise reread each new spec yourself: can it be understood with its ancestors alone?

Fix what is right, decline the rest with one line of reason, at most two rounds. A finding that would change a rule is not fixed here: it needs a Change Request on a locked spec. Report it.

## Step 9: Report

The new tree with titles and numbers of criteria, what stayed in the source, moved Change Requests, wishes not followed, old → new numbers (or the map file), references changed and left open, renamed files, tests run, findings of the review. Say that nothing is committed.
