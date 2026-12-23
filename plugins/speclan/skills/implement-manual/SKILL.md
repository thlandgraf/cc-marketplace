---
name: implement-manual
description: >-
  Implements the next open item of a manual implementation plan
  (speclan/.local/plans/*.plan.md, made by plan-manual) and moves its status.
  Use when the user asks to "implement next feature", "continue implementation",
  "pick up the plan" or "implement from plan".
argument-hint: "[plan file]"
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read-many *)
metadata:
  version: "0.6.0"
---

# SPECLAN Implement Manual

Pick up a manual implementation plan file and implement the next actionable item. The plan file is a pure data checklist — this skill carries the procedural knowledge for how to implement each item.

## Checkbox States

Plan files use four checkbox states to track progress:

| Checkbox | State | Meaning |
|----------|-------|---------|
| `[ ]` | Pending | Not yet started |
| `[~]` | In development | Implementation in progress |
| `[?]` | In review | Implementation finished, awaiting review |
| `[x]` | Done | Reviewed and accepted |

## Plan File Structure

The plan file has a three-level hierarchy:

```
- [ ] [F-XXXX] Feature Title                               ← Level 1
  - [F-XXXX](path/to/feature-spec.md)                      ← SPEC PATH (extract from parentheses)
  - [ ] [R-AAAA] Requirement Title                          ← Level 2
    - [R-AAAA](path/to/requirement-spec.md)                 ← SPEC PATH
  - [ ] [R-BBBB] Requirement Title                          ← Level 2
    - [R-BBBB](path/to/requirement-spec.md)                 ← SPEC PATH
    - [ ] [CR-0088] CR Title — CHANGE REQUEST: ...          ← Level 3
      - [CR-0088](path/to/change-request-spec.md)           ← SPEC PATH
- [x] [F-YYYY] Already Implemented Feature                  ← pre-checked
  - [F-YYYY](path/to/feature-spec.md)
  - [x] [R-CCCC] Already Done Requirement                   ← pre-checked
    - [R-CCCC](path/to/requirement-spec.md)
  - [ ] [CR-0042] New Change Request — CHANGE REQUEST: ...  ← pending
    - [CR-0042](path/to/change-request-spec.md)
```

Each checkbox line has a **markdown link sub-bullet** below it containing the spec file path inside the `(...)` parentheses. These paths are the primary data for reading spec files.

(See also: the plan-manual skill's `references/plan-file-format.md` for the canonical format spec.)

## Workflow Overview

**IMPORTANT: Always use `EnterPlanMode` at the start.** All steps below run in plan mode — research, parse, and build the implementation plan for user approval before executing.

1. Find plan files
2. Select plan file (ask if multiple, recommend latest)
3. Parse plan and find next actionable item (or exit if done)
4. Mark items `[~]` + set spec status to `in-development`
5. Ask user for implementation instructions
6. Execute implementation
7. Set spec status to `under-test`
8. Mark items `[?]` in plan file

## Step 1: Find Plan Files

If the user gave a plan file as the argument, use it and go to Step 3. Otherwise:

```bash
SPECLAN_DIR="./speclan"
PLANS_DIR="$SPECLAN_DIR/.local/plans"
ls "$PLANS_DIR"/*.plan.md 2>/dev/null
```

If no plan files found, report:
```
No manual implementation plans found.

Run the plan-manual skill first to create a plan from approved requirements.
```

## Step 2: Select Plan File

If only one plan file exists, use it automatically.

If multiple plan files exist, present them to the user using AskUserQuestion. Sort by filename (which contains the timestamp) and **recommend the latest one**.

## Step 3: Parse Plan and Find Next Actionable Item

Read the selected plan file. Parse the checkbox hierarchy:

1. Identify all features (level 1) by `[F-XXXX]` pattern
2. For each feature, identify its children (requirements `[R-XXXX]` and change requests `[CR-XXXX]`)
3. Note the spec file paths in the markdown link sub-bullets (read in Step 6)

**Find the first actionable item** using this priority:

1. **Resume `[~]`**: Find the first `[~]` checkbox in document order. A `[~]` item has a partial implementation in the codebase — search for existing code before continuing.
   - If it is a feature (level 1): Resume in **Mode A** — the feature and all its children (whether `[~]` or still `[ ]`).
   - If it is a requirement or CR under an `[x]` feature: Resume in **Mode B** — just that individual item.
2. **Feature `[ ]`**: A feature where the feature itself is `[ ]` — implement in **Mode A** (the whole feature with all `[ ]` children together)
3. **Late-added `[ ]`**: A `[ ]` requirement or CR whose parent feature is `[x]` — implement in **Mode B** (first `[ ]` child in document order, one per invocation)

Items marked `[?]` (in-review) or `[x]` (done) are skipped.

If no `[~]` or `[ ]` items exist, report completion and ask whether to remove the plan file using AskUserQuestion:

```
All items in this plan are complete. Nothing left to implement.

Plan file: {filename}

Delete the plan file?
```

If the user agrees, delete the plan file. Then **STOP**.

### Implementation Modes

**Mode A — Full Feature**: Feature checkbox is `[ ]`. Read the feature spec + ALL child requirement/CR specs. Implement everything together as one unit.

**Mode B — Individual Item**: Feature checkbox is `[x]` but has `[ ]` children (new requirements or CRs approved after the feature was implemented). Implement the first `[ ]` child in document order as a single work unit. Subsequent children are picked up in future invocations.

## Step 4: Mark as In-Development

### First: settle open questions, while the specs are still unlocked

Moving a spec to `in-development` locks its text, so do this before any change below. Search the specs of this work unit and their ancestor features for open questions (Grep `\[OPEN:|^## Open Questions`), and read these specs for gaps and contradictions that the implementation would run into. If there are any that bear on this work:

1. For each, look through the related specs and propose the best solution, marked **recommended**, with the reason and the specs it rests on, plus real alternatives (`${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md` → Using a spec with open questions).
2. Ask the user with AskUserQuestion, the recommended answer first. If you cannot ask, stop here with the questions and recommendations: change no mark, no status and no code.
3. Write each accepted answer into the spec as ordinary text, with a criterion where it can be checked, and remove the question in the same edit (`${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md → When a question is answered`). A locked ancestor takes a Change Request instead.
4. If the user leaves a question open and wants to go on, implement what doesn't depend on it, and name in the final report what does.

### Then: label the criteria

If the acceptance criteria of a spec in this work unit have no `AC<n>: ` labels, add them in the current order, markers and text untouched (`${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md` → Labels). Code and tests refer to them.

### Then: set the marks and statuses

Update the plan file checkboxes from `[ ]` to `[~]`:

**Mode A**: Mark the feature AND all its `[ ]` children as `[~]`.
**Mode B**: Mark only the individual `[ ]` item as `[~]`.

Also move every spec being marked `[~]` to `in-development` with the frontmatter helper. First read each spec's status:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read <spec file> </dev/null   # → data.lifecycle.status
```

Proceed only if it is `approved`, or it is `in-development` and this is the resume of a `[~]` plan item. Otherwise stop and tell the user the spec's status (the helper alone does not catch every case: `released` or `under-test` → `in-development` is a valid backward move inside the locked zone). Then set the status; the helper works in both tree formats (legacy and OKF), writes the status keys and, in OKF, the history entry, and enforces the move rules:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" set-status <spec file> in-development --by "claude-code/<model>"
```

Never edit `status:` / `x-speclan-status:` by hand. Only `approved` specs are implemented: if the helper refuses (e.g. `STATUS_TRANSITION_INVALID` for a spec that is still `draft` or `review`), stop and tell the user which spec is not approved yet, instead of implementing it.

(If resuming a `[~]` item, the marks and statuses are already correct — no change needed.)

## Step 5: Ask for Implementation Instructions

Display the next work unit and ask using AskUserQuestion:

**Mode A — Full Feature:**
```
## Next: [F-XXXX] Feature Title

Requirements:
- [R-AAAA] Req Title
- [R-BBBB] Req Title

What implementation instructions do you have?

Provide context about:
- Where to implement (files, modules, components)
- Technical approach preferences
- Constraints or existing patterns to follow
```

**Mode B — Individual Item (Requirement):**
```
## Next: [R-XXXX] Requirement Title

Parent feature: [F-YYYY] Feature Title

What implementation instructions do you have?
```

**Mode B — Individual Item (Change Request):**
```
## Next: [CR-XXXX] CR Title

CHANGE REQUEST — this modifies existing implementation.
Parent: [F-YYYY] Feature Title / [R-ZZZZ] Requirement Title

What implementation instructions do you have?
```

The user provides free-text instructions, or "none" to proceed without additional instructions.

## Step 6: Execute Implementation

### Read Spec Files

The plan file contains spec file paths in markdown link sub-bullets directly below each checkbox line. For example:

```
  - [ ] [R-0266] Free Slot Calendar
    - [R-0266](speclan/features/F-0297-.../R-0266-free-slot-calendar.md)
```

Extract the path from inside the parentheses `(...)` of each link sub-bullet. Then read each spec file.

**Mode A — Full Feature**: Read ALL of these spec files:
1. The feature spec (from the feature's link sub-bullet)
2. Every child requirement spec (from each requirement's link sub-bullet)
3. Every child CR spec (from each CR's link sub-bullet)

**Mode B — Individual Item**: Read BOTH of these:
1. The individual item's spec (from its link sub-bullet)
2. The parent feature's spec (from the feature's link sub-bullet, for context)

Do NOT skip any spec files. Every spec contains acceptance criteria and scope essential for correct implementation.

### Discover Specification Context

After reading the item specs, discover and read the broader context to understand the system being built:

**Ancestors** — walk up the directory tree from each spec file path. Each parent directory matching `F-XXXX-*` or `R-XXXX-*` is an ancestor entity. Find and read its spec file (the `*.md` file with the same name as the directory). For example, given:
```
speclan/features/F-1049-pet-management/F-1807-pet-status/F-1862-quarantine/F-1862-quarantine.md
```
The ancestors are F-1049 (pet-management) and F-1807 (pet-status) — read both specs to understand what system this feature belongs to and what "pet-status" means in context.

**References** — scan each spec body for markdown links to other specs (e.g., `[R-1496](../R-1496-reminder-messages/R-1496-reminder-messages.md)`). Read referenced specs to understand cross-cutting concerns, dependencies, and related functionality that the implementation must integrate with.

**Goals and product-wide rules** — read the goals of the spec and of its ancestors (they say why; they are not something to implement), and the product-wide root feature if the tree has one.

**What ancestors state applies here**, whatever their status (except `deprecated`), even when the item doesn't repeat it.

**Stop on open points found now.** If a contradiction or gap turns up only here, don't guess and don't pick a side: ask as in Step 4, with a recommended answer. The spec is locked by now, so an accepted answer that changes its text goes into a Change Request.

### Implement

Build a step-by-step implementation plan.

**For requirements**: Build new functionality as described in the spec.

**For change requests**: The CR spec references the entity it modifies (its parent ID: `spec-frontmatter.mjs read <CR file>` → `data.decoded.parentId`, in both tree formats; the parent is also the spec two directories above `change-requests/`). Read the parent entity's spec to understand the original design. Search the codebase for the existing implementation of that functionality. Alter the existing code as described in the CR spec — do NOT rebuild from scratch.

**For deprecation CRs** (`changeType: deprecation`, `data.decoded.changeType`): implementing the CR means **removing** the retired behaviour from the code (and its tests), not adding anything. The spec text stays as it is; the user merges the CR afterwards (`speclan-format` → `references/helper-commands.md` → Finishing a Change Request), which retires the parent.

**Tests:** Refer to a criterion by spec ID and label in the test's name or a comment (`R-1234 AC2`), so that it can be found again. For a change request use the CR's ID (`CR-0042 AC1`); the merge replaces it by the parent's.

Combine spec content with user's instructions from Step 5.

## Step 7: Update Spec Statuses to Under-Test

After implementation is complete, update the SPECLAN spec file frontmatter:

**Mode A**: Move the feature spec AND all implemented requirement/CR specs to `under-test`.
**Mode B**: Move only the individual item's spec to `under-test`.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" set-status <spec file> under-test --by "claude-code/<model>"
```

Before the status move, set `[~]` on each acceptance criterion that a passing test (or a successful walk of the real product) proves. This is a checkbox-marker edit, allowed on locked specs without a CR, in both formats. A criterion with evidence that it is **not** met (a failing test you could not fix, behaviour that contradicts it) gets `[f]`; fix the code and re-test first where you can. Leave the others `[ ]` and name them and why. Run `set-status … under-test` only when every criterion is `[~]` or the open ones are named as not provable by an agent (human-only judgement, no test possible); with an `[f]` criterion the spec stays `in-development`. Never `[x]`/`[!]` (a human confirmation), never `[>]`/`[-]` unless the user said so, and never `released`.

## Step 8: Mark as In-Review

Update the plan file checkboxes from `[~]` to `[?]`:

**Mode A**: Mark the feature AND all its children as `[?]`.
**Mode B**: Mark only the individual item as `[?]`.

Report completion:
```
Implemented {item description} — now in review.

Progress: {reviewed+done}/{total} items complete.
Remaining: {pending} items pending.

Run implement-manual again to continue.
```

## Error Handling

| Scenario | Action |
|----------|--------|
| No plan files found | Report error, suggest running plan-manual first |
| Plan file has no actionable items | Report all complete or in review |
| Spec file not found at path | Report error, skip to next actionable item |
| Plan file parse error | Report error with details |

## Notes

- Implements ONE work unit per invocation (full feature or individual item)
- Run repeatedly to work through the plan
- Works with plan files created by the `plan-manual` skill
- Progress is tracked via checkbox states: `[ ]` → `[~]` → `[?]` → `[x]`
- The plan file serves as a persistent audit trail across sessions
- `[x]` marking (done) is done by the user after review, not by this skill
