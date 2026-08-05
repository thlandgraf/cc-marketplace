---
name: Sync Specs from Session
description: This skill should be used when the user asks to "sync specs", "update specs from work", "record what we did", "add to speclan", "document implemented features", or wants to capture session work as SPECLAN specifications. Analyzes conversation context to identify implemented features and syncs with speclan directory.
version: 0.2.0
---

# Sync Specs from Session

Analyze the current session context to identify implemented features, compare with existing SPECLAN specifications, and create or update specs based on user confirmation.

## Core Principle: Implementation-Agnostic Specs

**SPECS MUST NEVER CONTAIN IMPLEMENTATION OR ARCHITECTURE DETAILS.** This skill analyzes code changes internally to understand WHAT was built, but specs describe only user-facing capabilities and business value. Never include file paths, code references, library names, technical approaches, architectural decisions, design patterns, or any implementation-specific information in generated specs.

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

### 1.2a Determine Status for Each Feature

A session is usually work in progress: some things were only discussed, some were half-built, some are finished but nobody has actually confirmed they work. The status you write must describe *that reality*, so a reader can tell at a glance what still needs doing. Don't reach for a single status for the whole sync — decide per entity, from evidence.

**The three statuses this sync produces:**

| Status | Means | Use when |
|---|---|---|
| `draft` | Nothing was implemented — only the specification exists | The capability was designed, discussed, or planned in the session, but no code was written for it |
| `in-development` | Partly implemented, not finished | Some of the described behavior works; parts are missing, stubbed, or marked TODO |
| `under-test` | Fully implemented; verification may still be outstanding | Every described behavior is built, but it has not been confirmed working by a human |

`review`, `approved`, `released`, and `deprecated` are not outcomes of a sync — they represent human judgments (a spec was reviewed, a release shipped) that this skill has no evidence for.

**How to gather evidence:**
1. Look at what the session actually changed — was code written for this capability at all, or was it only talked about?
2. Check for gaps in the implementation: TODO/FIXME markers, stubs, unhandled branches, functions that were planned but never written
3. Search for test files covering the implementation (`*.test.*`, `*.spec.*` in the same area) and check the session history — did tests run, and did they pass?
4. When torn between two statuses, pick the *less* complete one. Under-claiming costs a second look; over-claiming means finished-looking work silently ships unbuilt.

Note the consequence of this choice: `draft` stays editable, while `in-development` and `under-test` lock the entity so later corrections need a Change Request. That is another reason not to inflate status.

The determined status applies to new features, new requirements, and new change requests created by this sync.

### 1.2b Set Acceptance Criteria Checkbox States

Status alone is coarse — it says "partly done" without saying *which parts*. The acceptance criteria carry that detail, so set each checkbox from the same evidence rather than leaving them all open:

| State | Meaning here |
|---|---|
| `[ ]` | Open — no implementation covers this criterion yet |
| `[~]` | In progress — code implements this, but nobody has verified it holds |
| `[x]` | Done — verified, by a human or by a test that was run and passed |

Reserve `[x]` for criteria you actually saw confirmed in the session. Implemented-but-unverified is the common case in a sync and belongs in `[~]`: it signals "this should work, go check it" instead of falsely claiming it's been accepted.

This follows from the status: a `draft` entity has all criteria `[ ]`; an `in-development` entity has a mix of `[~]` and `[ ]`; an `under-test` entity has every criterion at `[~]` or `[x]` (nothing open, since all described behavior is built). If you find yourself writing an open criterion under `under-test`, the status is wrong — drop it to `in-development`.

### 1.3 Categorize Changes

Group related changes into logical features:
- Multiple file changes for one feature = single feature
- Independent changes = separate features
- Small fixes to existing features = requirement updates

## Step 2: Scan Speclan Directory

### 2.1 Detect Speclan Location

```bash
# Check common locations
if [ -d "speclan" ]; then
  SPECLAN_DIR="speclan"
elif [ -d "specs/speclan" ]; then
  SPECLAN_DIR="specs/speclan"
else
  # No speclan directory - all features are new
  SPECLAN_DIR=""
fi
```

### 2.2 Index Existing Specs

If speclan directory exists, build an index:

```bash
# List all features
find "$SPECLAN_DIR/features" -name "F-*.md" -type f 2>/dev/null

# Extract titles and paths
for f in $(find "$SPECLAN_DIR/features" -name "F-*.md" -type f); do
  id=$(grep "^id:" "$f" | head -1 | cut -d: -f2 | tr -d ' ')
  title=$(grep "^title:" "$f" | head -1 | cut -d: -f2-)
  echo "$id|$title|$f"
done
```

### 2.3 Build Existing Spec Map

Create a mapping of:
- Feature ID → Title → File path (spec file location, not code)
- Feature ID → Status (for edit rules)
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
| Related capability | Match found, status editable | **UPDATE** existing feature |
| Related capability | Match found, status locked | **CHANGE_REQUEST** needed |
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

  change_requests:
    - parent_id: "F-1089"
      title: "Add Export Feature"
      reason: "Feature is in-development status"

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
   - Proposed status: `under-test` (built this session, not yet verified)
2. **Password Reset** - Self-service recovery for forgotten passwords
   - Proposed status: `draft` (discussed only, nothing built)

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
      - label: "CR for F-1089: Data Export"
        description: "Create change request for locked feature"
      - label: "Requirement for F-1142"
        description: "Add file format validation requirement"
```

### 4.3 Handle User Response

- **Selected items**: Proceed to create/update
- **"Other" response**: User may provide custom instructions
- **No selection**: Skip spec updates

## Step 5: Apply Changes

### 5.1 Generate IDs

For new entities, generate collision-free IDs:

```bash
SCRIPT="${CLAUDE_PLUGIN_ROOT}/skills/speclan-id-generator/scripts/generate-id.mjs"

# Generate a feature ID
FEATURE_ID=$(node "$SCRIPT" --type feature --speclan-root "$SPECLAN_DIR" --raw)

# Generate a requirement ID under a parent feature
REQ_ID=$(node "$SCRIPT" --type requirement --parent "$FEATURE_ID" --speclan-root "$SPECLAN_DIR" --raw)
```

### 5.2 Create New Features

For each new feature:

1. **Create directory structure:**
   ```bash
   mkdir -p "$SPECLAN_DIR/features/F-####-slug"
   mkdir -p "$SPECLAN_DIR/features/F-####-slug/requirements"
   ```

2. **Write feature file** with YAML frontmatter:
   ```yaml
   ---
   id: F-####
   type: feature
   title: <Title>
   status: <determined in Step 1.2a — draft, in-development, or under-test>
   owner: <from session or "Developer">
   created: "<ISO-8601>"
   updated: "<ISO-8601>"
   goals: []
   ---

   # <Title>

   ## Overview
   <Description from session analysis - focus on WHAT and WHY, not HOW>

   ## Scope
   <Bullet points of functionality - user-facing capabilities, not code details>
   ```

Specs must be 100% implementation and architecture agnostic. For the complete DO/DON'T list with examples, consult `references/implementation-agnostic-guidelines.md`.

### 5.3 Update Existing Features

For features with editable status (draft, review, approved):

1. **Read current file**
2. **Update relevant sections:**
   - Add new scope items (user-facing capabilities only)
   - Update description if needed (keep implementation-agnostic)
3. **Advance status and criteria to match the evidence** — a `draft` spec whose behavior the session actually built is no longer a draft. Re-run the Step 1.2a judgment against the spec as it now reads, and move any acceptance criteria the session implemented from `[ ]` to `[~]` (or `[x]` if verified). Leave the status alone when the session only reworded or extended the spec without building anything.
4. **Update `updated` timestamp**
5. **Write file back**

**Remember:** Never add implementation details, architecture decisions, code references, or technical approaches to existing specs.

### 5.4 Create Change Requests

For locked entities (features or requirements in-development, under-test, released):

1. **Generate CR ID:**
   ```bash
   CR_ID=$(node "$SCRIPT" --type change-request --speclan-root "$SPECLAN_DIR" --raw)
   ```

2. **Create CR file:**
   ```yaml
   ---
   id: CR-####
   type: changeRequest
   title: <Change title>
   status: <determined in Step 1.2a — draft, in-development, or under-test>
   owner: Developer
   created: "<ISO-8601>"
   updated: "<ISO-8601>"
   parentId: <F-#### or R-####>
   parentType: <feature or requirement>
   changeType: enhancement
   description: <Brief description - user-facing, no implementation details>
   changes: |
     <Detailed change narrative - describe WHAT changes for users, not HOW it's implemented>
   ---
   ```

   **Note:** Change request descriptions must also be implementation-agnostic (see guidelines).

3. **Place in correct location (adjacent to target entity):**
   ```
   # For features:
   speclan/features/F-####-slug/change-requests/CR-####-slug.md

   # For requirements:
   speclan/features/.../requirements/R-####-slug/change-requests/CR-####-slug.md
   ```

### 5.5 Create New Requirements

For requirements under existing features:

1. **Generate requirement ID**
2. **Create requirement directory structure:**
   ```bash
   mkdir -p "speclan/features/F-####-parent/requirements/R-####-slug"
   ```
3. **Write requirement file:**
   ```
   speclan/features/F-####-parent/requirements/R-####-slug/R-####-slug.md
   ```
   Give it a status from Step 1.2a, and write its Acceptance Criteria checkboxes at the states determined in Step 1.2b — `[~]` for criteria the code covers but nobody has confirmed, `[ ]` for ones nothing implements yet:
   ```markdown
   ## Acceptance Criteria

   - [~] Given a file is uploaded, when the format is invalid, then the upload is rejected with an explanation
   - [ ] Given a file exceeds the size limit, when it is uploaded, then the user is told before processing starts
   ```
4. **Update parent feature's `updated` timestamp**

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

### Next Steps
- Review created specs for accuracy
- Assign goals to new features
- Process pending change requests
```

## Edge Cases

### No Speclan Directory

If speclan/ doesn't exist:
1. Ask user if they want to initialize it
2. If yes, create basic structure:
   ```bash
   mkdir -p speclan/goals speclan/features speclan/templates
   ```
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
Use for collision-free ID generation.

### Spec Converter
If user also has speckit, consider syncing there too.
