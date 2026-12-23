---
name: plan-manual
description: >-
  Writes a checklist plan file of all approved SPECLAN features, requirements
  and change requests, in implementation order. Use when the user asks to "plan
  manual implementation", "create a manual plan", "list approved specs for
  implementation" or "prepare an implementation plan".
argument-hint: "[F-####|R-####|CR-#### | speclan directory]"
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read-many *)
  - Bash(node "${CLAUDE_SKILL_DIR}/scripts/approved-scope.mjs" *)
metadata:
  version: "0.8.0"
---

# SPECLAN Plan Manual

Generate a plan file listing all approved SPECLAN features, requirements, and change requests as an ordered hierarchical checklist. The plan file is written to `speclan/.local/plans/` as an audit trail and implementation checklist.

The plan file is **pure data** — no embedded operational prompts. The `implement-manual` skill carries the procedural knowledge.

## Workflow Overview

1. Detect speclan directory
2. Query approved specifications (features, requirements, change requests)
3. Group children by parent, determine pre-check status
4. Determine implementation order
5. Create plan file
6. Validate plan file
7. Present summary to user

## Step 1: Detect Speclan Directory and Scope

The optional argument is either a spec ID or a path:
- `F-####`, `R-####` or `CR-####` → `SCOPE_ID`: the plan covers only that spec and everything below it. `SPECLAN_DIR` is `./speclan`.
- anything else → `SPECLAN_DIR` (the path to the speclan directory), no scope.
- none → `SPECLAN_DIR="./speclan"`, `SCOPE_ID=""`.

Check that `SPECLAN_DIR` exists (it has `features/` or `goals/`). If not, report the error and stop.

## Step 2: Query Specifications

**MANDATORY: Use the query script for querying. Do NOT manually glob or grep to discover approved specs.**

Run this as one Bash command, with the scope ID at the end or left out for the whole tree. It counts all and approved specs in scope and lists the approved ones:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/approved-scope.mjs" ./speclan [F-####|R-####|CR-####]
```

Output: `scope` (the path covered, `null` for the whole tree); `counts.features|requirements|changeRequests` = `{ total, approved }` in scope; `featureRequirements` = per approved feature, how many requirements it has and how many of them are approved; `approved.features|requirements|changeRequests` = arrays with `id`, `slug`, `type`, `path`, `title`, `status`. These arrays are `APPROVED_FEATURES`, `APPROVED_REQS` and `APPROVED_CRS` below. Do not use `query.mjs --parent` for the scope: it lists only direct links, not the whole subtree.

If it prints `{"error":"SCOPE_NOT_FOUND",…}`, report that the ID is not in the tree and stop.

If all three approved arrays are empty, report the counts, so the user sees "no specs" apart from "none approved", e.g. "Under F-8923: 1 feature, 4 requirements, 0 change requests; none approved." Then:
```
No approved specifications found in speclan/.

Open questions in a spec ([OPEN: …], ## Open Questions) are best settled before approving; you decide.
To approve specs for implementation, approve them in the SPECLAN extension, or move them one step per call
(draft → review → approved); never edit status keys by hand:
  node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" set-status <spec file> review --by "claude-code/<model>"
  node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" set-status <spec file> approved --by "claude-code/<model>"
```

## Step 3: Build Hierarchy

Build a tree containing **only approved items and their ancestor chain**. Items that are neither approved nor ancestors of approved items are **excluded** from the plan.

### 3a: Approved Items

All items from `APPROVED_FEATURES`, `APPROVED_REQS`, and `APPROVED_CRS` are the actionable items — they appear as `[ ]` in the plan.

### 3b: Resolve Parent Chains

For each approved requirement and change request, resolve its full parent chain up to the feature level by **reading the spec files directly**.

**Read frontmatter through the helper, in both tree formats** (legacy and OKF spell the keys differently, and in OKF the plain `status:` is only a derived value):
```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read <spec file>
```
Use `data.lifecycle.status` as the status, `data.decoded.title`, and `data.decoded.parentId` / `data.decoded.parentType` for CRs. The field names below (`parentId`, `status:`) mean these decoded values. A requirement's parent feature is always its directory (the feature folder above `requirements/`).

**Approved requirements** — the parent feature is the enclosing feature directory (the folder above `requirements/`). Read the parent feature spec to get its title and status.

**Approved change requests** — read the spec → extract `parentId` and `parentType` frontmatter fields:
- If `parentType: requirement` → the CR nests under that requirement at level 3. Navigate to the parent requirement spec (two directory levels up from `change-requests/`) to get the requirement's title and status; its feature is the enclosing feature directory (the folder above `requirements/`). Both the requirement and the feature are ancestors.
- If `parentType: feature` → the CR nests directly under the feature at level 2. Read the feature spec.

**To find a parent spec from a CR path:** The parent directory is two levels up from the CR file (above `change-requests/`):
```
CR path:   speclan/.../requirements/R-YYYY-.../change-requests/CR-ZZZZ-slug.md
Parent:    speclan/.../requirements/R-YYYY-.../R-YYYY-*.md
```

### 3c: Assemble the Tree

**CRITICAL: The checkbox is determined by the spec's `status:` field, NOT by whether the item was in the query results.**

For each item in the tree, assign the checkbox by reading its spec status:

1. `status: approved` → `[ ]` (pending implementation)
2. Any other status (`in-development`, `under-test`, `released`) → `[x]` (already past planning)

**Only items with `status: approved` get `[ ]`.** Ancestors resolved in Step 3b are NOT approved — they MUST be `[x]`.

**Do NOT include sibling items that have no approved descendants.**

### Example

Given: F-1049 (`released`), R-5847 (`released`), CR-2630 (`approved`):

```
- [x] [F-1049] Pet Management   ← released, ancestor → [x]
  - [x] [R-5847] Pet Status Changes    ← released, ancestor → [x]
    - [ ] [CR-2630] Add a Quarantine Status — CHANGE REQUEST: find and alter existing implementation
```

F-1049 and R-5847 are `[x]` because their status is NOT `approved`. Only CR-2630 is `[ ]` because its status IS `approved`. **Never mark a non-approved spec as `[ ]`.**

## Step 3b: Determine Implementation Order

Use the `implementation-order` agent (Task tool, subagent_type: `speclan:implementation-order`) to determine optimal order.

**Feature ordering** — if there are 2 or more features:

```
Determine implementation order for features:
- F-XXXX
- F-YYYY
[list all feature IDs from Step 3]

SPECLAN directory: {SPECLAN_DIR}
```

If there is only 1 feature, no feature ordering needed.

**Requirement ordering** — for each feature with 2 or more requirements:

```
Determine implementation order for requirements:
- R-AAAA
- R-BBBB
- R-CCCC
[list all requirement IDs for this feature]

Parent feature: F-XXXX
SPECLAN directory: {SPECLAN_DIR}
```

Use the returned order to sequence items within each feature in the plan file.

## Step 4: Create Plan File

The Write tool creates `$SPECLAN_DIR/.local/plans/` if it is missing; no `mkdir` needed.

### Filename

```
speclan/.local/plans/{slug}.{YYYY-MM-DDTHH-MM}.plan.md
```

Characterize the plan's scope in exactly three hyphenated words as the slug. The slug should capture what the plan is about at a glance.

Examples: `appointment-booking`, `auth-flow-rework`, `pet-search`, `table-export-fix`

### Plan File Format

**Read the reference file** `${CLAUDE_PLUGIN_ROOT}/skills/plan-manual/references/plan-file-format.md` for the complete template, formatting rules, and concrete examples.

**CRITICAL: Follow the template in the reference file EXACTLY. Do NOT add operational prompts, code blocks, or your own wording. The plan file is a pure checklist.**

## Step 5: Validate Plan File

**Do NOT just re-read the plan file.** The plan file is the output being validated — it cannot validate itself. Instead, open each referenced spec file and compare its `status:` field against the checkbox in the plan.

For each checkbox line in the plan:

1. Extract the entity ID (e.g., `F-6089`, `R-5847`, `CR-2630`)
2. Extract the spec file path from the `(...)` parentheses in the link sub-bullet below it
3. **Read that spec file** using the Read tool — do NOT rely on any cached or in-memory data from earlier steps
4. Get the status with `spec-frontmatter.mjs read <spec file>` → `data.lifecycle.status` (never the plain `status:` line, which in an OKF tree is only the derived value)
5. Compare: `status: approved` → checkbox MUST be `[ ]`, any other status → checkbox MUST be `[x]`

If any mismatch is found, **fix it immediately** by editing the plan file. Then report the corrections:

```
Validation: fixed {count} checkbox(es):
- {ID}: status is {status}, changed [ ] → [x]
```

If all checkboxes are correct, proceed silently.

## Step 6: Present Summary

After the plan file is validated, display a summary:

```
## Manual Implementation Plan Created

Plan file: speclan/.local/plans/{filename}

Scope: {SCOPE_ID and its title, or "whole tree"}
{feature-count} features, {requirement-count} requirements, {cr-count} change requests.
{pending-count} items pending implementation.
{open questions, see below; omit if there are none}
{one line per approved feature from featureRequirements: "F-#### has no requirements" (requirements 0) or "F-#### has N requirements, none approved" (approved 0); omit features with approved requirements}

Run the `implement-manual` skill to start implementing.
```

**Open questions.** Search the planned specs and their ancestors (Grep `\[OPEN:|^## Open Questions`). If there are any that bear on the planned work, list them in the summary per spec, each with a **recommended** answer, its reason and the specs it rests on (`${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md` → Using a spec with open questions), and ask the user to settle them now: once implementation starts, the specs are locked and an answer needs a Change Request. Write accepted answers into the specs as ordinary text in place of the questions (`${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md → When a question is answered`). The plan is created either way.

## Error Handling

| Scenario | Action |
|----------|--------|
| No speclan directory | Report error, stop |
| Spec ID argument not in the tree (`SCOPE_NOT_FOUND`) | Report it, stop |
| No approved specs (all three arrays empty) | Report the counts ("none approved" vs no specs at all) and the guidance to approve specs |
| Query script not found | Read statuses with `find speclan/features -name '*.md' \| node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read-many -` (`lifecycle.status`); never grep `status:` lines, they differ between the formats |
| Parent feature not found | Warn, list item without feature context |

## Notes

- This skill only creates the plan file — it does not start implementation
- To work through a custom plan file without stopping per item, use `/speclan:implement-custom:sequential` instead
- The plan file at `speclan/.local/plans/` serves as an audit trail and implementation reference
- The `.local/` directory is typically gitignored and holds per-user state
- The `implement-manual` skill uses checkbox states (`[ ]` → `[~]` → `[?]` → `[x]`) to track progress
