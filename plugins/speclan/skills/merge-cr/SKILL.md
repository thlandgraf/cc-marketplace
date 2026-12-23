---
name: merge-cr
description: >-
  Merges finished SPECLAN Change Requests into the spec they change: works the
  agreed rule into the text, joins the acceptance criteria and, with
  --update-codebase, moves the references in code and tests along.
argument-hint: "<CR-#### … | F-/R-####> [--update-codebase]"
disable-model-invocation: true
allowed-tools:
  - Read
  - Glob
  - Grep
---

# Merge Change Requests

**Arguments:** $ARGUMENTS

A Change Request is part decision, part working record. The merge takes the decision into the spec and leaves the working record in the CR, which stays readable. Read `${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/SKILL.md` first; its operating rules apply (one helper step per Bash call, absolute paths, body files in `<root>/.local/tmp/`).

Typing this command is the user's instruction to merge the CRs it names, not any others. **`--update-codebase`** also allows changing references in code and tests. Without it, nothing outside the spec tree changes. Never commit.

## Step 1: Which Change Requests

- `CR-####` names them. `F-####` or `R-####` means the open CRs of that spec.
- No ID, or something vague ("the finished ones"): list the mergeable CRs by parent with their titles and ask which. Don't sweep the tree.
- A CR that is **already merged**, together with `--update-codebase`: skip to Step 6 with its saved map `<root>/.local/merge/<CR>.map.json`. No map: build one by comparing the CR's criteria with the parent's, and show it before using it.

Read each CR's status with `read-many`. Report and leave alone:

- a CR on a locked spec that is not in `in-development` or later: its change is not built yet;
- a finished CR (merged or closed), and one whose parent is deprecated;
- a CR that **proposes no change** (it records an observation or asks something), or has an open question about the change itself. Merging would bury the question. Point it out with your recommended answer (`speclan-format` → `references/spec-rules.md` → Using a spec with open questions).

Never change a status to make a CR mergeable.

**Several CRs on one parent:** read all of them first, then merge one after the other, oldest first (`created`, then the first commit of the file; a CR that names another one is the later one). If the order stays unclear and they contradict each other, ask. After about five, stop and let the user look before you go on.

## Step 2: Does the code cite these specs?

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/criteria-refs.mjs" find --ids <parent>,<CR> --root <spec root> --repo <project>
```

`perId` counts the references to criteria; `files` also lists files that only mention an ID. This decides the numbers:

| Code cites the parent's criteria | `--update-codebase` | Numbers in the merged list |
|---|---|---|
| no | either | numbered anew from AC1 in list order |
| yes | yes | numbered anew from AC1; Step 6 updates the references |
| yes | no | **every existing number stays**; a new criterion takes the highest number + 1 |

In the last case renumbering would silently point the code to other criteria. If the parent's list has no labels yet, a criterion's position counts as its old number.

If the project is not in a git repository, `find` refuses: keep the numbers, and say that you could not check the code.

## Step 3: Write the merged text

Read the parent and the CR in full, then `references/working-in.md`. Keep a copy of the parent in `<root>/.local/tmp/<ID>.before.txt` (`.txt`, so that nothing takes it for a spec). Write the parent's complete new body to `<root>/.local/tmp/<CR>.merged.md` and the number map to `<root>/.local/merge/<CR>.map.json`:

```json
{ "R-1234": { "1": ["R-1234", 1], "2": null, "3": ["R-1234", 2] }, "CR-0042": { "1": ["R-1234", 3] } }
```

Every old number of both lists appears: with its new place, or with `null` when the criterion is gone. A CR criterion that repeats one of the parent's points to that one.

Then read the **whole** new body once more as a tester would. Look for text the CR has made untrue: "only", "every", "never", "exactly one", and the overview. Correct it in the same body, because it belongs to the same decision. If another spec now contradicts the parent, don't edit it: name both places and propose a solution.

## Step 4: Show and merge

Run `finalise-cr` with `--dry-run`, then show the user: what changes in the text, the criteria (new, replaced, dropped as duplicates), the numbers, what stays in the CR, and corrected text that the CR did not mention. Go on without asking when nothing is left to decide. Ask when you corrected such text, a criterion disappears that the CR does not name, or two CRs conflict.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" finalise-cr <CR file> --outcome merged --user-instructed \
  --by 'claude-code/<model>' --parent-body <root>/.local/tmp/<CR>.merged.md \
  --criteria-map <root>/.local/merge/<CR>.map.json
```

Leave `--criteria-map` out only when the merge touches no criteria. Both formats work the same way; in the older one the CR moves to `_archived/`, so use `cr.path` from the result from now on. Refusals and deprecation CRs: `speclan-format` → `references/helper-commands.md` → Finishing a Change Request.

## Step 5: References in other specs

The helper has re-pointed them, in locked specs too: `specRefs.changed`. Look at every entry of `specRefs.reported`:

- `unclear` (such as `AC1–AC3`) and `not-a-spec` (notes, records): correct it with one Edit where the meaning is plain. If the write guard refuses it in a locked spec, report the place with old and new number, don't work around it.
- `removed`: it names a criterion that is gone. Point it to the one that replaced it, or report it.
- `frozen` (deprecated specs, finished CRs): leave it.

## Step 6: References in the code

**Without `--update-codebase`:** change nothing. Report how many references still name the CR (they still resolve, the CR stays readable), and that `/speclan:merge-cr <CR> --update-codebase` moves them later.

**With it:** preview, then write:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/criteria-refs.mjs" apply --map <root>/.local/merge/<CR>.map.json --root <spec root> --repo <project>
```

- `changed`: comments and test titles. Read each line: does the new number fit what the line says? Leave wrong ones out with `--skip file:line`. A quoted criterion text that no longer fits was outdated before: report it.
- `check`: places the tool leaves alone, each with its reason. Take one in with `--include file:line` only when you have read it and it is a comment or a test title. **Text the program uses at run time and database migrations are never changed**, only reported. Ranges are rewritten by hand.
- `renamed`: test files whose name carries the old ID. Correct the places in `mentionedIn`.
- `uncommittedBefore`: files that already had uncommitted changes. Go ahead and name them in the report.

Repeat the command with the same options and `--write`. It must run once per map: the numbers it writes would be translated again by a second run. Then look at the diff and run the tests in the changed files with the project's own command. A test that failed before is not yours to fix; say so.

With several CRs, finish this step for one CR before you merge the next.

## Step 7: Review

- **Several CRs, or a `breaking` one:** start a fresh `general-purpose` agent with the brief in `references/review-brief.md`. Give it the files, not your reasons.
- **Otherwise** answer the brief's questions yourself, by rereading parent and CR.

Fix what is right, decline the rest with one line of reason. The parent is locked again after the merge: a wrong word that the write guard refuses to change is reported to the user, not worked around. At most two rounds.

## Step 8: Report

Per parent: the merged CRs and the parent's status now, what changed in the text, criteria new, replaced and dropped, what stayed in the CR, old → new numbers, references changed and left open, renamed files, tests run, findings of the review, CRs not merged and why. Say that nothing is committed.
