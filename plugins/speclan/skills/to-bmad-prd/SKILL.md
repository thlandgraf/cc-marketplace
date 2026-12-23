---
name: to-bmad-prd
description: >-
  Writes a BMAD PRD directly from approved SPECLAN specs, without the BMAD
  skills.
argument-hint: "[feature IDs…]"
disable-model-invocation: true
allowed-tools:
  - Read
  - Write
  - Edit
  - Bash
  - Glob
  - Grep
  - Skill
---

# SPECLAN To-BMAD-PRD

Generate a BMAD-standard PRD (Product Requirements Document) directly from approved SPECLAN specifications using a standalone converter. This approach does NOT require BMAD skills to be installed — it builds the PRD using SPECLAN's own mapping rules.

For the BMAD-native approach (richer output, requires BMAD skills), use `/speclan:to-bmad` instead.

## Prerequisites

This skill requires:
- **BMAD-METHOD installed** in the project (`_bmad/` directory)
- **Approved SPECLAN specifications** to convert

## Instructions

### 1. Check BMAD Installation

Verify BMAD is installed by checking for the `_bmad/` directory:

```bash
ls _bmad/ 2>/dev/null
```

If `_bmad/` does not exist:
```
Error: BMAD-METHOD is not installed in this project.

Install BMAD first: npx bmad-method install

The /speclan:to-bmad-prd command generates a BMAD-compatible PRD
that integrates with BMAD's validation and editing workflows.
```

Ensure the output directory exists (create if missing):
```bash
mkdir -p _bmad-output/planning-artifacts
```

Also read the BMAD config for project metadata:
```bash
cat _bmad/bmm/config.yaml 2>/dev/null
```

### 2. Check for Existing PRD

Look for an existing PRD in the output directory using Glob:

- Glob pattern: `_bmad-output/planning-artifacts/**/[Pp][Rr][Dd]*.md`

If a PRD exists, warn the user:
```
Warning: Existing PRD found at _bmad-output/planning-artifacts/PRD.md

Options:
1. Overwrite the existing PRD
2. Write to a different path
3. Cancel

What would you like to do?
```

Wait for user confirmation before proceeding.

### 3. Find Approved Features

Query SPECLAN directory for features with `status: approved`:

```bash
QUERY_SCRIPT="${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs"
node "$QUERY_SCRIPT" --type feature --filter-status approved --full <speclan-dir>
```

**Note:** The speclan-dir is a **positional argument** (last argument), NOT a named flag.

**If specific feature IDs provided as arguments:**
- Only include specified features
- Verify each is approved (warn if not)
- Allow override with confirmation:
```
/speclan:to-bmad-prd F-1001 F-1003

Including specified features:
- F-1001: approved [checkmark]
- F-1003: draft [warning] (not approved)

Proceed with F-1003 despite draft status? [y/N]
```

**If no approved features found:**
```
No approved features found for PRD generation.

To approve features for export:
1. Name open questions left in a spec (`[OPEN:` or `## Open Questions` in the text) before it is approved; the user decides whether to settle them first. Review features and approve them with `node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" set-status <file> review --by "claude-code/<model>"`, then the same with `approved` (draft specs go to `review` first, one step per call), or in the SPECLAN extension; never edit status keys by hand
2. Run /speclan:to-bmad-prd again

Current feature statuses:
| Feature | Status |
|---------|--------|
| F-1001 | draft |
| F-1002 | review |
| ... | ... |
```

### 4. Collect SPECLAN Content

For each approved feature (or specified features), gather the full specification tree:

**4a. Read vision and mission:**
- Read `speclan/vision.md` (if it exists)
- Read `speclan/mission.md` (if it exists)

**4b. Read Goals:**
- Find all goals that reference the included features via `contributors` field
- Extract goal titles, success indicators, and measurable outcomes

**4c. Read Parent Features:**
- Read each approved parent feature's full content
- Note scope tags (`scope-mvp`, `scope-growth`, `scope-vision`) for phased development
- Note `nfr` tag for Non-Functional Requirements categorization

**4d. Read Child Features:**
- For each parent feature, find child feature directories
- Read child feature content (user stories, scope)

**4e. Read Requirements:**
- For each feature (parent or child), read all requirements
- Extract titles, descriptions, acceptance criteria
- Note the parent feature for FR grouping

**Open questions** in the collected specs or their ancestors: name them with a **recommended** answer each and ask the user before going on (`${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md` → Using a spec with open questions). Those left open go into the PRD as open, never as settled requirements.

### 5. Determine Project Context

Extract context for PRD metadata:

```bash
# Get project name from BMAD config if available
PROJECT_NAME=$(grep "project_name:" _bmad/bmm/config.yaml 2>/dev/null | sed 's/project_name: *//' | tr -d '"'"'")

# Get author
AUTHOR=$(git config user.name)

# Get date
DATE=$(date +%Y-%m-%d)
```

If project name not found in BMAD config, derive from the repository name or ask the user.

### 6. Generate BMAD PRD

Construct the PRD document following BMAD's standard structure. The generated PRD must be compatible with `/bmad-bmm-validate-prd` and `/bmad-bmm-edit-prd` workflows.

#### SPECLAN Traceability Links

All generated PRD sections include markdown links back to source SPECLAN files (relative to project root). This creates bidirectional traceability for downstream BMAD workflows:

- **FR/NFR lines** → link to the source requirement file (`R-####`)
- **Capability area / NFR category headers** → link to the parent feature file (`F-####`)
- **Product Scope feature bullets** → link to the feature file
- **User Journey prose** → link features on first mention
- **Project-type section prose** → link requirements inline

Link format: `([R-####](speclan/features/F-####-name/.../R-####-name/R-####-name.md))`

#### PRD Structure

```markdown
---
stepsCompleted: [generated-from-speclan]
inputDocuments: [speclan-specifications]
workflowType: 'prd'
date: '{DATE}'
lastEdited: '{DATE}'
classification:
  projectType: {PROJECT_TYPE}  # from BMAD config, omit if unknown
  domain: {DOMAIN}             # from BMAD config, omit if unknown
  complexity: {COMPLEXITY}     # from BMAD config, omit if unknown
---

# Product Requirements Document - {PROJECT_NAME}

**Author:** {AUTHOR}
**Date:** {DATE}
```

**Frontmatter rules:**
- Always include `date` and `lastEdited` in frontmatter for downstream tooling. Both are set to the generation date.
- Include `classification` fields when available from `_bmad/bmm/config.yaml`
- If BMAD config has no classification, omit the `classification` block entirely rather than using placeholders

#### Sections

Read `references/prd-sections.md` now. It defines the source, template and rules of each section, in this order: 1 Executive Summary, 2 Success Criteria, 3 Product Scope, 4 User Journeys, 5 Functional Requirements, 6 Non-Functional Requirements, 7 Project-Type Requirements (only when configured).

### 7. Write PRD File

Write the generated PRD:

```bash
PRD_PATH="_bmad-output/planning-artifacts/PRD.md"
```

Or use user-specified path if provided.

### 8. Quality Check Pass

After writing, scan the generated PRD for common quality issues before presenting the summary.

**8a. FR/NFR Implementation Leak Detection:**

**Generalization principle:** The categories below are representative, not exhaustive. Any term describing HOW the system is built internally — data structures, code organization, architecture decisions, design patterns, timing mechanisms — rather than WHAT the user experiences or WHAT quality is achieved should be flagged and rewritten.

Scan all generated FR and NFR lines for implementation terms. Flag and rewrite any matches:

| Pattern category | Examples | Rewrite direction |
|---|---|---|
| Architecture patterns | `state machine`, `event bus`, `game loop`, `immutable state` | Describe the capability: "manage transitions", "trigger [action] in response to [events]" |
| Code patterns | `pure function`, `side effects`, `emit and subscribe` | Describe the quality: "independently testable", "consistent behavior" |
| Data structures | `data model(s)`, internal representations | Describe the entities: "represent [things] with [attributes]" |
| Implementation verbs | `implement [X]`, `define [structure]` | Drop the verb or describe the outcome |
| Data formats | `JSON file`, `YAML file`, `SQLite` | Use "local file", "persistent storage" |
| Internal timing | `tick`, `frame buffer`, `render pass` | Use observable measurements: time thresholds, "without visible [artifact]" |

**8b. Developer-Infrastructure FR Detection:**

Scan FR actors — any FR where the actor is "Project" or "Build system" should have been placed in NFRs (Code Quality). If found in FRs, warn in the output summary.

**8c. NFR Measurement Method Check:**

Scan all generated NFR lines. Each NFR must contain at least one of three acceptable measurement forms:

1. **Numeric threshold**: a concrete number with units (e.g., `< 33ms`, `< 500ms`, `> 80%`, `under 1MB`)
2. **Verification method**: an explicit how-to-verify clause (e.g., `verified by screenshot comparison on each platform`, `as measured by profiler trace`)
3. **Concrete test protocol**: a specific test scenario with pass/fail criteria (e.g., `play-tester completing first wave without instructions`)

Flag NFRs that lack ALL three forms. Common violations:
- "perceptible" / "imperceptible" — needs a threshold or verification method
- "consistent" — needs a definition of what consistency means + how to verify
- "non-blocking" — architecture term, replace with a time threshold (e.g., `< 500ms`)
- "current and LTS versions" — specify the runtime name and version policy (e.g., `Node.js current and active LTS releases`)
- Subjective terms without test protocol (e.g., "without reading documentation" needs `verified by play-tester completing X without Y`)

Report flagged NFRs in the summary for user attention.

**8d. Prose Section Leak Detection:**

Scan prose sections (Executive Summary, Product Scope bullets, "What Makes This Special") for architecture pattern terms from the 8a detection table. These sections are synthesized from SPECLAN feature body content, which may carry through implementation language that was stripped from FRs but not from overviews.

Common patterns in prose:
- "event-driven architecture" → "game-event-triggered" or "responsive to game events"
- "state machine architecture" → "phase management" or "structured transitions"
- "immutable data flow" → "consistent data handling"

When detected, rewrite the prose phrase to use capability language. Unlike FR/NFR violations (which block quality), prose violations are low-severity — report in the summary as "prose polish" items but do not block the output.

### 9. Output Summary

```
## PRD Generation Complete

Generated BMAD-standard PRD from SPECLAN specifications.

### Source
| Type | Count |
|------|-------|
| Goals | X |
| Features | Y |
| Requirements | Z |

### Generated PRD
Location: _bmad-output/planning-artifacts/PRD.md
Sections: Executive Summary, Success Criteria, Product Scope, User Journeys, Functional Requirements, Non-Functional Requirements
Total FRs: N
Total NFRs: M

### Next Steps (using BMAD workflows)
1. **Validate:** /bmad-bmm-validate-prd — Run BMAD's 13-step PRD validation
2. **Refine:** /bmad-bmm-edit-prd — Interactively refine with PM agent
3. **Continue pipeline:** /bmad-bmm-create-architecture — Generate architecture from the PRD
4. **Epic breakdown:** /bmad-bmm-create-epics-and-stories — Break PRD into implementable epics
```

### 10. Handle Edge Cases

**Features without requirements:**
- Include the feature as a capability area header
- Add a comment: `<!-- No FRs generated: feature has no linked requirements -->`
- Note in summary for user attention

**Requirements without acceptance criteria:**
- Generate FR line from requirement title/description
- Note in summary that acceptance criteria are missing

**No vision.md or mission.md:**
- Synthesize Executive Summary from feature descriptions
- Note: "Executive Summary synthesized from feature set. Refine with /bmad-bmm-edit-prd."

**Mixed scope and unscoped features:**
- Scoped features go to their respective phase
- Unscoped features default to MVP with a note

## Integration Notes

This skill generates a BMAD-compatible PRD artifact. The PRD is designed to work with BMAD's downstream workflows:

- **Validation** (`/bmad-bmm-validate-prd`): Checks format, density, measurability, traceability, implementation leakage, domain compliance, completeness
- **Editing** (`/bmad-bmm-edit-prd`): Interactive refinement with PM agent (John)
- **Architecture** (`/bmad-bmm-create-architecture`): Architect agent (Winston) derives technical decisions from the PRD
- **Epics** (`/bmad-bmm-create-epics-and-stories`): PM agent breaks PRD into implementable stories

The BMAD pipeline unlocked by a valid PRD:
```
PRD -> Architecture -> Epics & Stories -> Sprint Planning -> Implementation
```
