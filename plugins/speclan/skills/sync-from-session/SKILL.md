---
name: sync-from-session
description: >-
  Finds what was built in the current session, compares it with the SPECLAN
  specs and creates or updates specs after the user confirms. Use when the user
  asks to "sync specs", "update specs from work", "record what we did", "add to
  speclan" or "document implemented features".
argument-hint: "[--dry-run] [hints…]"
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read-many *)
metadata:
  version: "0.2.0"
---

# Sync Specs from Session

Analyze the current session context to identify implemented features, compare with existing SPECLAN specifications, and create or update specs based on user confirmation.

## Core Principle: WHAT, not HOW

**Specs describe what a user can observe, never the internals.** This skill analyzes code changes internally to understand WHAT was built. Specs keep the user-facing capabilities, business value and outward interfaces (commands and flags, APIs, file formats, configuration, limits, error messages); they leave out internals (source file paths, modules, classes, internally used libraries, algorithms, schema, design patterns). A platform, technology or architectural boundary the project prescribes becomes a constraint requirement of its own. Details: `references/implementation-agnostic-guidelines.md`.

## Arguments

- `--dry-run`: analyse and show every change (Steps 1–4), write nothing, and end with "Dry run complete. No changes made."
- Everything else is a hint that steers the analysis: focus areas ("focus on", "look at src/api/"), must-haves ("don't miss", "important"), exclusions ("ignore", "skip") and context ("we added", "bugfix for"). Look at focus areas first, check at the end that every must-have is covered, and leave exclusions out.

## When to Use

- After completing implementation work and wanting to document it
- When user asks to sync or update specs based on recent work
- To capture newly implemented functionality in SPECLAN format

## Workflow Overview

```
1. Analyze Session → 2. Scan Speclan → 3. Compare & Diff → 4. Ask User → 5. Apply Changes
```

## Step 1: Analyze Session Context

Review the conversation history to identify:

### 1.1 Code Changes Made (Internal Analysis)

Look for patterns indicating implementation (for internal matching only - these details are NOT included in specs):
- Files created or modified (Write/Edit tool usage)
- Functions, classes, or components added
- API endpoints implemented
- Database schema changes
- Configuration updates

**Purpose:** Use these implementation signals to identify WHAT was built, then translate into user-facing capability descriptions for specs.

### 1.2 Extract Feature Information

For each identified change, extract:

```yaml
feature_candidate:
  title: "<descriptive name>"
  description: "<what it does for users and why it matters>"
  _code_paths: ["<files involved>"]  # INTERNAL USE ONLY - for matching, never included in specs
  type: "new" | "enhancement" | "bugfix"
  scope: "feature" | "requirement" | "both"
  _status_evidence:                  # INTERNAL USE ONLY - for status determination
    code_exists: none | partial | complete
    has_tests: true | false
    tests_pass: true | false | unknown
    human_verified: true | false | unknown
```

**Note:** `_code_paths` and `_status_evidence` are used internally. They are NEVER written to spec files.

### 1.2a Determine the Status to Propose for Each Feature

A session is usually work in progress: some things were only discussed, some were half-built, some are finished but nobody has actually confirmed they work. The status you write must describe *that reality*, so a reader can tell at a glance what still needs doing. Don't reach for a single status for the whole sync — decide per entity, from evidence.

**The three statuses this sync produces:**

| Status | Means | Use when |
|---|---|---|
| `draft` | Nothing was implemented — only the specification exists | The capability was designed, discussed, or planned in the session, but no code was written for it |
| `in-development` | Partly implemented, not finished | Some of the described behavior works; parts are missing, stubbed, or marked TODO |
| `under-test` | Fully implemented; verification may still be outstanding | Every described behavior is built, but it has not been confirmed working by a human |

`review`, `approved`, `released`, and `deprecated` are not outcomes of a sync — they represent human judgments (a spec was reviewed, a release shipped) that this skill has no evidence for.

**New specs are always created as `draft`** (SPECLAN rule, also for behaviour that is already built). The status determined here is a **proposal** for the user, shown in Step 4 and in the report ("already built and tested: under-test?"). Never walk a spec through `review` and `approved` yourself to reach it. The user moves the spec, in the SPECLAN extension or by telling you each step explicitly; then use `set-status`, one step per instruction.

**How to gather evidence:**
1. Look at what the session actually changed — was code written for this capability at all, or was it only talked about?
2. Check for gaps in the implementation: TODO/FIXME markers, stubs, unhandled branches, functions that were planned but never written
3. Search for test files covering the implementation (`*.test.*`, `*.spec.*` in the same area) and check the session history — did tests run, and did they pass?
4. When torn between two statuses, pick the *less* complete one. Under-claiming costs a second look; over-claiming means finished-looking work silently ships unbuilt.

Note the consequence of this choice: `draft` stays editable, while `in-development` and `under-test` lock the entity so later corrections need a Change Request. That is another reason not to inflate the proposal.

The proposed status applies to new features, new requirements, and new change requests created by this sync; all of them are written as `draft`.

### 1.2b Set Acceptance Criteria Checkbox States

Status alone is coarse — it says "partly done" without saying *which parts*. The acceptance criteria carry that detail, so set each checkbox from the same evidence rather than leaving them all open:

| State | Meaning here |
|---|---|
| `[ ]` | Open — no implementation covers this criterion yet |
| `[~]` | Evidence: a test covering this criterion passed in the session, or the agent walked the real product successfully. Code that merely exists stays `[ ]` |

Never set `[x]` (or `[!]`): only a person confirms a criterion, not even a passing test or an instruction lets an agent tick it (SPECLAN rule; the write guard refuses it in OKF trees). Leave existing `[x]` marks as they are. Name the tests that passed in your summary, so the person can confirm the criteria.

The checkboxes describe what is proven, even though the new spec starts as `draft`: criteria with evidence (a passing test or a successful walk of the real product) are `[~]`, the rest `[ ]`. They must agree with the proposed status: proposing `under-test` needs every criterion at `[~]` (or `[x]` already set by a person), or the open ones named as not provable by an agent and why. Otherwise propose `in-development`.

### 1.2c Look for Undocumented Behaviour

Specs written before the work are rarely complete. For each change ask what a user can now see, which edge cases it handles, and what it validates or promises. Typical requirements that only show up in the code:

| In the code | Likely missing requirement |
|---|---|
| `if (retries > 3) throw …` | Failed operations are retried up to 3 times |
| `toast.success('Changes saved')` | The user gets confirmation when changes are saved |
| `if (!user.hasPermission('admin')) return 403` | Only administrators can use this function |
| validation, error messages, defaults, limits, timeouts | Input rules, messages, default values, limits |

Most syncs should produce new requirements, not only feature updates.

### 1.3 Categorize Changes

Group related changes into logical features:
- Multiple file changes for one feature = single feature
- Independent changes = separate features
- Small fixes to existing features = requirement updates

## Step 2: Scan Speclan Directory

### 2.1 Check the Spec Tree

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" --state
```

`data.root` is the speclan root. `speclan` (legacy) and `okf` both work. On `half-migrated` or `update-required` stop and quote `data.message`. On `empty` or no tree, see "No Speclan Directory" below.

### 2.2 Index Existing Specs

If speclan directory exists, build an index with the query script. It reads both formats (legacy and OKF) and prints id, title, path and the lifecycle status of every feature:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" --type feature --full <speclan root>
```

Never grep `id:` or `status:` lines yourself: in OKF trees the keys are `x-speclan-id` and `x-speclan-status`, and the plain `status` is a derived value.

### 2.3 Build Existing Spec Map

Create a mapping of:
- Feature ID → Title → File path (spec file location, not code)
- Feature ID → Status (for edit rules): the lifecycle status from the query output above
- Feature ID → Key capabilities (for semantic matching)

**Note:** Use titles and capability descriptions for matching, not code paths. Well-formed specs should not contain implementation or architecture references.

## Step 3: Compare and Generate Diff

### 3.1 Match Session Work to Existing Specs

For each feature candidate from session:

1. **Title similarity check**: Compare with existing feature titles
2. **Capability overlap**: Check if the described functionality matches existing features
3. **Description similarity**: Semantic comparison of purpose and user-facing behavior

**Note:** Matching is based on functional capabilities and user outcomes, not on code paths, implementation details, or architectural decisions.

### 3.2 Classify Each Change

| Session Feature | Existing Spec | Classification |
|-----------------|---------------|----------------|
| New capability | No match | **CREATE** new feature |
| Related capability | Match found, status editable (draft, review, approved) | **UPDATE** existing feature |
| Implements the match's existing criteria | Match locked (in-development, under-test, released) | **MARKERS**: set evidence-backed `[~]` directly (a marker edit, no CR) and propose the next status |
| New behaviour | Match locked | **ADD_REQUIREMENT** or sub-feature: a `draft` child under it (`render-new --parent`, no CR) |
| The agreed text itself must change | Match locked | **CHANGE_REQUEST** needed |
| Anything | Match deprecated | **SKIP** and report (frozen: no edits, no CRs) |
| Enhancement | Partial match | **ADD_REQUIREMENT** to feature |

### 3.3 Prepare Change Summary

Build a structured summary:

```yaml
# NOTE: _code_paths are INTERNAL ONLY for matching - never written to specs
changes:
  create:
    - title: "User Authentication"
      description: "Secure login with automatic session refresh"
      _code_paths: ["src/auth/", "src/middleware/auth.ts"]  # internal matching only

  update:
    - id: "F-1142"
      title: "Pet Management"
      changes: "Added bulk import capability for pet records"
      _code_paths: ["src/pets/import.ts"]  # internal matching only

  change_requests:            # only when agreed text of a locked spec must change
    - parent_id: "F-1089"
      title: "Export includes archived records"
      reason: "F-1089 is in-development and its text says archived records are excluded"

  requirements:
    - feature_id: "F-1142"
      title: "Validate CSV format on import"
      _code_paths: ["src/pets/validators/csv.ts"]  # internal matching only
```

## Step 4: Ask User for Confirmation

Present the identified changes to the user using AskUserQuestion or direct prompting.

### 4.1 Summary Format

```markdown
## Identified Changes from Session

Based on our session, I identified the following potential spec updates:

### New Features to Create
1. **User Authentication** - Secure login with automatic session refresh
   - Created as `draft`; proposed status: `under-test` (built this session, not yet verified by a person)
2. **Password Reset** - Self-service recovery for forgotten passwords
   - Created as `draft` (discussed only, nothing built)

### Existing Features to Update
1. **F-1142 Pet Management** - Add bulk import capability for pet records
   - Current status: draft (editable)

### Change Requests Needed
1. **F-1089 Data Export** - Feature is locked (in-development)
   - Proposed: Add export option for user data

### New Requirements
1. For **F-1142**: Validate file format on import
```

**IMPORTANT:** Keep descriptions implementation-agnostic (see `references/implementation-agnostic-guidelines.md`).

Show the proposed status for every item. The user knows things you can't infer from the transcript — that a feature was hand-tested, or that a "finished" module is still missing a case — and surfacing your reasoning lets them correct it before the status locks the entity.

### 4.2 Ask for User Selection

If a matched spec or its ancestors have open questions that bear on these changes, name them first, each with a **recommended** answer, its reason and sources (`${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md` → Using a spec with open questions). What was built in the session is a hint, not the decision: say so when it already behaves one way, and ask. Until the user settles a question it stays in the spec.

Use AskUserQuestion to let user choose:

```yaml
questions:
  - question: "Which changes would you like to apply to specs?"
    header: "Apply"
    multiSelect: true
    options:
      - label: "Create: User Authentication"
        description: "New feature for secure login with session refresh"
      - label: "Update: F-1142 Pet Management"
        description: "Add bulk import capability to existing feature"
      - label: "CR for F-1089: Export includes archived records"
        description: "Change request: the locked feature's agreed text changes"
      - label: "Requirement for F-1142"
        description: "Add file format validation requirement"
```

### 4.3 Handle User Response

- **Selected items**: Proceed to create/update
- **"Other" response**: User may provide custom instructions
- **No selection**: Skip spec updates

## Step 5: Apply Changes

Every frontmatter value comes from the SPECLAN frontmatter helper, in both tree formats (legacy and OKF); never write frontmatter by hand. Check the tree format first (`speclan-format` → "Two Formats"); in OKF trees follow `references/okf-keys.md`.

**Shell variables do not survive between Bash calls.** Every snippet below is self-contained: it names the helper by its full path, `node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs"`. Look up the owner and the speclan root once, each in a call of its own, then write them literally (absolute paths) into each command. Run each render-new as a Bash command of its own: no `cd`, no `&&` chain, no `$(...)`.

- Owner: a responsible human, `git config user.email`; ask the user if it is empty, never "Developer" or an agent.
- By: `claude-code/<model>`.
- Body text: write it with the Write tool to `<speclan root>/.local/tmp/<slug>.body.md` (Write creates the folder; one fresh file per spec, never reuse one without reading it), then pass that path with `--body`. Never `/tmp`, `$TMPDIR` or `mktemp`. Leftover body files are harmless; mention them, don't chain an `rm`. Never put spec or session text into a double-quoted shell string or a heredoc (backticks and `$(...)` in it would run); pass titles in single quotes, with an embedded `'` written as `'\''`.
- Project templates: before writing a feature or requirement body, look in `speclan/templates/features/` / `templates/requirements/` (goals: `templates/goals/`). When one fits, write the body in its sections (the required ones stay); pass `--template <file>` with the body.

### 5.1 IDs

`render-new` mints collision-free IDs itself (end-biased, checked against the whole tree). Don't call the ID generator separately.

### 5.2 Create New Features

For each new feature (the helper checks and writes the file, folders included):

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" render-new --write --root /abs/project/speclan --type feature \
  --title '<Title>' --owner '<owner email>' --by "claude-code/<model>" \
  [--parent F-#### for a child feature] [--goals G-###,…] \
  --body /abs/project/speclan/.local/tmp/<slug>.body.md
```

The body starts with `# <Title>`, then `## Overview` (WHAT and WHY, not HOW), `## Scope` (user-facing capabilities) and `## Acceptance Criteria` with the checkbox states from Step 1.2b. Output `{data:{written:true,id,path,goalContributors?}}`; don't write the file again. The spec is `draft`; its proposed status goes into the report.

WHAT, not HOW: internals out, outward interfaces and prescribed constraints in. For the full keep-out / keep-in list with examples, consult `references/implementation-agnostic-guidelines.md`.

### 5.3 Update Existing Features

For features with an editable status (draft, review, approved):

1. **Read the current file** and keep a copy of its text.
2. **Update the body:** add scope items (user-facing only), adjust the description if needed (WHAT, not HOW), and move criteria with evidence (a passing test or a walk of the real product) from `[ ]` to `[~]` (never `[x]`/`[!]`). Criteria keep their `AC<n>: ` labels, new ones take the highest number + 1; label an unlabelled list in its current order (`speclan-format` → `references/spec-rules.md` → Labels).
3. **Write the file back** (Edit or Write).
4. **Trust and dates:** OKF: `node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" stamp-generated <file> --previous <copy> --by "claude-code/<model>"` (it sets `generated` and `x-speclan-updated` if the body changed materially). Legacy: set `updated` to today's date (`YYYY-MM-DD`) if body or criterion text changed; not for marker-only changes.
5. **Status:** don't change it. If the session built what the spec describes, add a proposal to the report ("F-1142 is built: move to in-development?").

**Remember:** Never add internals (code references, modules, internal libraries, architecture decisions) to existing specs.

### 5.4 Create Change Requests

Only when the agreed text of a locked feature or requirement (in-development, under-test, released) must change. Markers, frontmatter and new behaviour (a `draft` child) need no CR; deprecated specs are frozen and get none.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" render-new --write --root /abs/project/speclan --type changeRequest \
  --parent <F-#### or R-####> --change-type enhancement --title '<Change title>' \
  --owner '<owner email>' --by "claude-code/<model>" \
  --body /abs/project/speclan/.local/tmp/<slug>.body.md
```

The CR body starts with `# <Change title>`, then a `## Change` section describing WHAT changes for users (the current agreed text and what replaces it), a `## Rationale` section (why; it stays in the CR), then `## Acceptance Criteria` with the new and replacing criteria, each replacing one marked `(replaces "<old criterion text>")` (at least one; `speclan-format` → `references/writing-guide.md` → Writing Change Requests). No `--description` on CRs. The helper places the CR next to its parent (`<parent>/change-requests/`) as `draft`. `PARENT_NOT_LOCKED`: the parent is editable, so update it directly instead (5.3). Never merge or close a CR in this skill.

### 5.5 Create New Requirements

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" render-new --write --root /abs/project/speclan --type requirement \
  --parent F-#### --title '<Title>' --owner '<owner email>' --by "claude-code/<model>" \
  --body /abs/project/speclan/.local/tmp/<slug>.body.md
```

The body starts with `# <Title>` and has `## Acceptance Criteria` at the Step 1.2b states, e.g.:
```markdown
## Acceptance Criteria

- [~] AC1: Given a file is uploaded, when the format is invalid, then the upload is rejected with an explanation
- [ ] AC2: Given a file exceeds the size limit, when it is uploaded, then the user is told before processing starts
```
A requirement under a locked (in-development or later) feature is fine as a `draft` child. The parent's body is not touched; if the parent already keeps a `requirements:` list (`x-speclan-requirements:`), append the new ID (a frontmatter edit, no `updated` change). Never start such a list.

### 5.6 Finish the Batch

- For each new feature with `goalContributors`, add its ID to those goals' contributor list (a frontmatter-only edit: `contributors` / `x-speclan-contributors`).
- OKF trees: `node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" index-rebuild --root /abs/project/speclan` once at the end.
- A refusal from the helper or the write guard is final: report it, don't work around it.

## Step 6: Report Results

After applying changes, report:

```markdown
## Spec Sync Complete

### Created
- F-#### User Authentication (speclan/features/F-####-user-authentication/)
- R-#### CSV Validation (speclan/features/F-1142-pet-management/requirements/R-####-csv-validation/)

### Updated
- F-1142 Pet Management - added bulk import scope

### Change Requests Created
- CR-#### for F-1089 Data Export (speclan/features/F-1089-.../change-requests/)
- CR-#### for R-#### (speclan/.../requirements/R-####-.../change-requests/)

### Proposed Status Changes (for you to decide)
- F-#### User Authentication: created as draft; built and tested in this session → under-test?

### Next Steps
- Review created specs for accuracy
- Assign goals to new features
- Process pending change requests
```

## Edge Cases

### No Speclan Directory

If speclan/ doesn't exist:
1. Ask the user if they want to start a spec tree
2. If yes: `node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" init-tree --root ./speclan` (new trees are OKF; it writes the marker and the agent rule files). Never create the tree with mkdir or by writing `index.md` yourself.
3. Proceed with creating new features

### No Identifiable Features

If session has no clear feature work:
- Report: "No significant feature implementations detected in this session"
- Offer to manually describe what to document

### Ambiguous Matches

When a session feature could match multiple existing specs:
- Present options to user
- Let them choose the correct match or create new

## Integration with Other Skills

### SPECLAN Format
Reference for proper file structure and frontmatter fields.

### SPECLAN ID Generator
`render-new` mints IDs itself; the generator is only needed outside this flow.

### Spec Converter
If user also has speckit, consider syncing there too.
