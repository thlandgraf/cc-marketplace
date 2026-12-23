---
name: from-bmad
description: >-
  Imports BMAD-METHOD planning artifacts (PRD, epics, architecture) into a
  SPECLAN tree as goals, features and requirements, and re-imports later
  changes.
argument-hint: "[BMAD output directory]"
disable-model-invocation: true
allowed-tools:
  - Read
  - Write
  - Edit
  - Bash
  - Glob
  - Grep
  - Agent
---

# SPECLAN From-BMAD

Convert BMAD-METHOD planning artifacts (PRD, Epics, Architecture) to SPECLAN hierarchical format.

## Prerequisites

This skill requires understanding of both formats:

**BMAD Format** (source):
- BMAD-METHOD installed in the project (`_bmad/` directory)
- Planning artifacts in `_bmad-output/planning-artifacts/`
- PRD with Functional Requirements grouped by Capability Area (`FR#: [Actor] can [capability]`)
- Optional: Epics document with User Stories and BDD Acceptance Criteria
- Optional: Architecture Decision Document with NFRs
- YAML frontmatter with `workflowType`, `stepsCompleted`, `inputDocuments`

**SPECLAN Format** (target):
- Located in `speclan/` directory
- Entity hierarchy: Goal -> Feature -> Child Feature -> Requirement
- YAML frontmatter with proper IDs (G-###, F-####, R-####)
- Directory-based storage with `change-requests/` subdirectories

## Instructions

### 0. Check BMAD and the Spec Tree Format

First check that BMAD is installed in the project:

```bash
ls -d _bmad/
```

If `_bmad/` does not exist in the project root, **stop before any other work**, even when a directory was given as argument or planning artifacts exist. Create nothing, and don't create `_bmad/` yourself:

```
Error: BMAD-METHOD is not installed in this project (no _bmad/ directory).

Install BMAD first: npx bmad-method install
Then run /speclan:from-bmad again.
```

If a directory was given as argument and does not exist, stop too and name it.

Then check the spec tree:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" --state
```

- `speclan` (legacy) or `okf`: continue. **Every file is written as `speclan-format` → `references/converting.md` describes** (the SPECLAN frontmatter helper, which writes the tree's own format). Read it now.
- `half-migrated` / `update-required`: stop before doing any work and quote `data.message`.
- `empty` / not found: ask whether to start a spec tree; if yes, `node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" init-tree --root ./speclan` (new trees are OKF).

### 1. Choose the Import Mode

Read every spec once with `read-many` (converting.md §5) and pick the mode:
- **No specs yet:** first import, steps 2-14.
- **Specs with BMAD provenance:** re-import (see Re-Import below).
- **Specs, but none from BMAD:** additive import. Don't ask about overwriting. Create new specs only: never update, overwrite or orphan an existing spec. Before writing, search existing titles and bodies for the same behaviour. Still create the new specs, and list each overlap in the summary with both rules side by side. Where the two contradict each other, the new spec carries the point as `[OPEN: …?]`, not as a rule (converting.md §2). For a locked overlap, propose a change request or a draft child under it; don't file it.

### 2. Locate BMAD Artifacts

Locate BMAD planning artifacts in order of priority. Use Glob to find them:

- **Primary:** PRD document — glob `_bmad-output/planning-artifacts/**/[Pp][Rr][Dd]*.md`
- **Secondary:** Epics document — glob `_bmad-output/planning-artifacts/**/[Ee]pic*.md`
- **Tertiary:** Architecture document — glob `_bmad-output/planning-artifacts/**/[Aa]rchitect*.md`

If argument provided, use that directory instead of `_bmad-output/planning-artifacts/`.

**PRD is required.** If no PRD found:
```
Error: No PRD document found in BMAD planning artifacts.

Expected: _bmad-output/planning-artifacts/PRD.md (or similar, or the directory given as argument)

Create a PRD first using BMAD:
  /bmad-bmm-create-prd
```

### 3.–5. Parse the BMAD Artifacts

Read `references/parsing-bmad.md` now and extract the PRD (step 3), the epics (step 4) and the architecture document (step 5) as it describes. Later steps refer to its step numbers.

### 6. Map to SPECLAN Entities

Build the entity tree before generating files:

**Parent Features** (from PRD Capability Areas + Epic alignment):
- One parent feature per capability area
- Title from capability area header (cleaned, no "Capability Area" prefix)
- Tags: `scope-mvp`, `scope-growth`, or `scope-vision` based on Product Scope section
- If epics provide richer structure, prefer epic-derived titles

**Child Features** (from Epic Stories, if epics available):
- One child feature per story within an epic
- User story format preserved in body
- Tags inherit from parent + story-specific priority if present

**Requirements** (from individual FRs, AR#s, and UX#s):
- One requirement per FR, AR, or UX entry
- Title: descriptive language from FR/AR/UX (strip all prefixes: `FR#:`, `AR#:`, `UX#:`, strip actor prefix for title)
- Body: full text plus `## Acceptance Criteria`: the source's criteria where there are any, otherwise at least one criterion derived from the FR's statement
- Acceptance criteria as single-line checkboxes (Given/When/Then where the source has it)

**NFR Features** (from Non-Functional Requirements):
- One parent feature per NFR category, tagged `nfr`
- NFR features are **flat** -- requirements are placed directly under the parent feature (no child features)
- **Deduplication with functional requirements:** When an NFR describes the same behavior as an existing functional requirement (e.g., "clean terminal exit" appears as both FR53 and NFR7), the NFR requirement body should cross-reference the functional requirement rather than duplicating its acceptance criteria. Use: `Enforces quality attribute for the behavior specified in R-XXXX.` followed by the NFR-specific measurable threshold (e.g., "under all exit conditions including SIGTERM, SIGINT, and uncaught exceptions"). Its `## Acceptance Criteria` still holds one criterion for that NFR-specific threshold.

**Developer-Infrastructure FR Reclassification:**
- FRs flagged in step 3e as developer-infrastructure (actor is "Project" or "Build system") MUST be reclassified as NFRs under a **"Code Quality"** parent feature tagged `nfr`.
- Common patterns to reclassify: code organization standards, linting/formatting enforcement, type checking, test coverage requirements, naming conventions, architectural boundary enforcement, build configuration, module system configuration.
- These describe project quality attributes, not user-testable capabilities. In a PRD they would be NFRs; in SPECLAN they belong under an NFR feature.
- When reclassifying, rewrite the requirement title to describe a measurable quality attribute (e.g., "Enforce code linting standards" → "Zero linting violations in continuous integration").

**CRITICAL RULES:**

1. **DO NOT add back-references.** No `## Source` sections linking to BMAD files.

2. **All generated entities end in `review`** -- converted specs need review, not initial drafts. They are created as `draft` and moved with `set-status <file> review` (converting.md §3).

3. **Every file body MUST start with `# Title`** -- H1 heading matching the frontmatter `title` field. No content before it. Subsequent sections use `## Heading` (H2) and below.

4. **Directory and file names must be clean** -- Names must match pattern `{PREFIX}-{digits}-{kebab-slug}`. No curly braces, spaces, quotes, or other special characters.

5. **DO NOT carry over BMAD identifiers** into SPECLAN specs. No FR1, FR2, NFR-1, Epic 1, Story 1.2 references. SPECLAN entities have their own identity. Describe requirements in plain language.

6. **DO NOT create template directories.** The skill generates `goals/` and `features/` trees only.

7. **Requirements use directory-based storage** -- Each requirement is a directory containing its .md file: `requirements/R-ZZZZ-slug/R-ZZZZ-slug.md`. NEVER store requirements as flat files.

8. **IDs come from the helper** -- `render-new` mints each ID collision-free against what is on disk, so create one spec at a time. Never generate IDs yourself.

9. **WHAT, not HOW** (`speclan-format` → `references/spec-rules.md` → WHAT, not HOW). Specs describe what a user can observe; the internals stay out. This applies to ALL entities including goals, success indicators, acceptance criteria, feature Key Entities sections, and NFR requirement bodies.

   - **Strip internals**: modules, classes, internally used libraries and frameworks, algorithms, database schema, source file paths, and architecture patterns describing internal structure (`state machine`, `event bus`, `game loop`, `immutable state`, `pure function`, `side effects`, `data model(s)`, `emit and subscribe`). Rewrite them as the user-visible outcome.
   - **Keep outward interfaces**: what users (developers, for a technical product) see and use stays as written: commands and flags, APIs and endpoints, file formats a user reads or writes (`JSON export`, `YAML config file`), configuration files, limits, error messages.
   - **Keep constraints, as requirements**: a platform, runtime, technology or architectural boundary the PRD or architecture *prescribes* (e.g. "runs on Node.js 20+", "no network access", "must use the company SSO") is a framework condition. State it as a requirement of its own (under the NFR or project-type feature), not woven into functional text.
   - **Strip implementation verbs**: "implement X" → just "X"; "define [internal structure]" → "represent [entities] with [attributes]"; "manage [internal mechanism]" → describe the user-visible outcome.
   - **Coding conventions** (e.g., `kebab-case` identifiers in source code) are internals: describe the quality attribute instead ("all identifiers follow a consistent, documented naming scheme"), unless the convention is visible to users (e.g. a CLI flag naming scheme).
   - **Replace internal language with capability language** — examples:
     - "state machine" → "manage transitions between [phases/states]"
     - "event bus" / "emit and subscribe" → "trigger [action] in response to [events]"
     - "immutable state" / "pure function" → "consistent [state] across [cycles]" or "independently testable with no external dependencies"
     - "data model(s)" → "represent [entities] with [attributes]"
   - **Code Quality NFRs are not exempt**: Architecture language in Code Quality requirements must also be rewritten to describe the quality outcome, not the implementation technique (unless it is a prescribed boundary, see above).
   - **Allowed**: Domain-specific standards that ARE the requirement (e.g., "ANSI colors", "Unicode block elements", "UTF-8", "raw mode", "cursor") — these describe WHAT, not HOW

10. **No empty child features** -- Every child feature MUST have at least one requirement. If a BMAD story has no FRs/ARs/UXs assigned via the FR Coverage Map, either: (a) decompose the story's scope items into individual requirements, or (b) merge the story into a sibling child feature. Never create a child feature without requirements.

11. **Only what the source says.** Fill a section only with what the BMAD documents state. Out of Scope lists only exclusions the source names (e.g. a later scope phase, or a sibling spec of this import that covers it); otherwise leave it out. A derived criterion restates the FR. A rule you infer (a limit, an edge case) is never written as a rule: put the question into the spec (`[OPEN: …?]` or `## Open Questions`, converting.md §2) and list it in the summary.

### 7. Identify Feature Groupings

Before generating files, finalize the feature hierarchy:

**If only PRD available (no epics):**
- Each capability area = one Parent Feature
- All FRs within a capability area become direct Requirements (flat, no child features)
- NFR categories = additional Parent Features tagged `nfr` (flat)
- Project-type features (from step 3h) = additional Parent Features (flat)

**If PRD + Epics available:**
- Use FR Coverage Map to determine Parent Feature grouping: each Epic = one Parent Feature, with FRs assigned per the coverage map (NOT per PRD capability area)
- Stories within the epic = Child Features under the parent
- FRs assigned to that epic (via coverage map) = Requirements distributed among child features or directly under the parent
- AR# and UX# additional requirements = Requirements assigned to the most relevant parent feature
- FRs not in the coverage map = Requirements under their original PRD capability area feature
- NFR categories = additional Parent Features tagged `nfr` (flat structure — requirements directly under parent, no child features)
- Project-type features (from step 3h) = additional Parent Features (flat structure)

**Flat vs. hierarchical:** the filesystem says which requirements a feature has. Never start a `requirements:` list on a new feature (converting.md §4).

### 8. IDs

`render-new` mints IDs (end-biased among siblings, collision-checked against the whole tree). Work top-down, one spec at a time: parent features, then each parent's child features, then requirements, then goals.

### 9. Determine Owner

`OWNER` is the git author of the BMAD PRD file, else the current git user; ask if both are empty. Never an agent name or a placeholder. Resolve it as converting.md shows.

### 10. Generate SPECLAN Files

Write files **top-down**: all parent features first, then child features (`--parent`), then requirements (`--parent`). Each file must be on disk before its children are rendered. Body file, title quoting and the `render-new --write` call follow converting.md ("Body text and titles", §2): never put BMAD text into a double-quoted shell string or an unquoted heredoc; one render-new per Bash call, never a script that writes spec files.

**Templates:** if `speclan/templates/<goals|features|requirements>/` holds a template that fits an entity, its sections are the body; pass `--template <file>` with it (converting.md §2). Put each section listed below into the template's matching section (the user story goes into its `## User Stories`) and never add a second section for the same content. Only `# Title` and `## Acceptance Criteria` are required either way.

#### Parent Feature (one per Capability Area / NFR Category)

```
render-new --write --type feature --title '<from capability area header, cleaned>' --owner "$OWNER" --by "$BY"
  --source "bmad:epic-N=repo:<path>/epics.md"     # or bmad:capability-area-slug=repo:<path>/prd.md; OKF: bmad-epic-N / bmad-<area-slug>
  --tags scope-mvp     # or scope-growth, scope-vision; NFR features: nfr,scope-mvp
then, once per level: set-status <file>… review
```

NFR features have a flat structure: requirements directly under the parent (`render-new --write --type requirement --parent <NFR feature ID>`), no child features. No `requirements:` list is needed; the filesystem says it.

**Directory layout** (the helper creates it; shown for orientation):

```
speclan/features/F-XXXX-slug/
├── F-XXXX-slug.md              <- parent feature file
├── F-YYYY-child-1/             <- child feature (sibling of parent .md)
│   ├── F-YYYY-child-1.md
│   └── requirements/
│       └── R-ZZZZ-req/
│           └── R-ZZZZ-req.md
└── F-YYYY-child-2/             <- another child feature
    └── ...
```

**IMPORTANT: Child feature directories are SIBLINGS of the parent .md file, NOT nested inside a subdirectory named after the parent.**

**Body content:** Must start with `# Title`. Then: Overview (from PRD context), Scope (Out of Scope only per rule 11), Key Entities (only when the source names them), and `## Acceptance Criteria`: the area's success criteria restated as checkbox criteria (at least one).

#### Child Feature (one per Epic Story, if epics available)

```
render-new --write --type feature --parent <parent feature ID> --title '<from story title, descriptive>' --owner "$OWNER" --by "$BY"
  --source "bmad:story-N.M=repo:<path>/epics.md"   # OKF: bmad-story-N-M
  --tags scope-mvp
then, once per level: set-status <file>… review
```

**Directory:** `speclan/features/F-XXXX-parent/F-YYYY-child/`
**Body content:** Must start with `# Title`. Then: the user story (As a... I want... so that...), once, Scope, Business Context, and `## Acceptance Criteria` (the story's acceptance criteria, at least one).

#### Requirement (one per FR)

```
render-new --write --type requirement --parent <child or NFR feature ID> --title '<descriptive title from FR -- no FR numbers, no actor prefix>' --owner "$OWNER" --by "$BY"
  --source "bmad:FR23=repo:<path>/prd.md"   # or bmad:AR5, bmad:UX3; OKF: bmad-fr23 / bmad-ar5 / bmad-ux3
then, once per level: set-status <file>… review
```

**Directory:** Under parent or child feature: `requirements/R-ZZZZ-slug/R-ZZZZ-slug.md`

Requirements use **directory-based storage** (the helper writes it this way):
```
CORRECT:  requirements/R-ZZZZ-slug/R-ZZZZ-slug.md
WRONG:    requirements/R-ZZZZ-slug.md  <- flat file, NEVER do this
```

**Body content:** Must start with `# Title`. Then: Description (plain language, WHAT not HOW), and `## Acceptance Criteria` with at least one criterion. If the original BMAD FR had acceptance criteria or the matching epic story had BDD criteria, convert them; if neither has any, derive at least one testable criterion from the FR's statement. Format:

```markdown
## Acceptance Criteria

- [ ] AC1: **Given** [precondition]; **When** [action]; **Then** [expected outcome]
```

**CRITICAL: Single-line format.** Each acceptance criterion MUST be a single `- [ ]` line; a Given/When/Then criterion keeps its parts on that line, separated by semicolons. Multi-line format breaks markdown checkbox rendering — the When/Then become orphaned paragraphs outside the checkbox.

### 11. Create Goals

After all features and requirements are generated, analyze the full set of features and synthesize Goals from PRD Success Criteria:

0. **Use an existing goal that fits.** Read the existing goals first. When one covers a success-criteria theme, link the contributing features to it (step 4) and create no new goal for that theme.

1. **Map the remaining Success Criteria to Goals:**
   - `### User Success` subsection -> one Goal focused on user outcomes
   - `### Business Success` subsection -> one Goal focused on business metrics
   - `### Technical Success` subsection -> one Goal focused on technical quality
   - If subsections have distinct measurable outcomes, create separate Goals per outcome cluster

2. **Create one Goal per theme:**

```
render-new --write --type goal --title '<from success criteria theme>' --owner "$OWNER" --by "$BY"
  --source "bmad:success-criteria:user=repo:<path>/prd.md"   # or :business, :technical; OKF: bmad-goal-user / -business / -technical
then, once per level: set-status <file>… review
```

Body content: Must start with `# Title`. Then: Overview (what this goal achieves and why), Success Indicators (measurable outcomes from PRD success criteria), Contributing Features (linked list).

3. **Assign contributing features** -- Map each parent feature to the Goal(s) it most contributes to. Each parent feature should have at least one Goal. A feature can contribute to multiple Goals.

4. **Link goals and features** (frontmatter-only edits, converting.md §4): the goal(s) on each parent feature (`goals` / `x-speclan-goals`; sub-features inherit), and the contributing parent features on each goal (`contributors` / `x-speclan-contributors`). This is also how an existing goal, locked or not, gets the new features.

### 12. Create Vision and Mission (only if missing)

After the full specification tree is generated (features, requirements, AND goals), create `speclan/vision.md` or `speclan/mission.md` only when that file does not exist. Never rewrite an existing one. If the PRD does not fit what it says, note that in the summary.

**Vision** (`speclan/vision.md`):
```markdown
# Vision

[From PRD Executive Summary vision statement. One paragraph: the aspirational future state the product enables. Forward-looking, inspirational. Implementation-agnostic.]
```

**Mission** (`speclan/mission.md`):
```markdown
# Mission

[From PRD Executive Summary problem/solution statement. One paragraph: what the product does, for whom, and how it delivers value. Present-tense, concrete. Implementation-agnostic.]
```

### 13. Cross-Link Entities

When the whole tree is on disk, follow `references/cross-linking.md`: link the first mention of another spec's functionality in each file this import created, in the body only, never to itself. Then finish per converting.md §6 (OKF `index-rebuild`, tree check).

### 14. Output Summary

```
## Conversion Complete

Converted BMAD planning artifacts to SPECLAN hierarchical format.

### Source Documents
- PRD: [path]
- Epics: [path or "not found"]
- Architecture: [path or "not found"]

### Created Entities
| Type | Count |
|------|-------|
| Goals | X (plus existing goals linked) |
| Parent Features | Y |
| Child Features | Z |
| Requirements | W |

### Structure
speclan/
├── vision.md      (only if it was missing)
├── mission.md     (only if it was missing)
├── goals/
│   └── G-XXX-strategic-theme.md
└── features/
    └── F-XXXX-capability-area/
        ├── F-XXXX-capability-area.md
        ├── F-YYYY-story-1/
        │   ├── F-YYYY-story-1.md
        │   └── requirements/
        │       └── R-ZZZZ-description/
        │           └── R-ZZZZ-description.md
        └── F-YYYY-story-2/
            └── ...

### Open Questions
- Overlaps with existing specs (both rules, proposed CR or draft child)
- Rules the source implies but doesn't state (not written into the specs)

### Next Steps
1. Review converted specifications: check entity titles and descriptions
2. Review goal groupings and adjust if needed
3. Adjust feature hierarchy if needed
4. Name open questions left in a spec (`[OPEN:` or `## Open Questions` in the text) before it is approved; the user decides whether to settle them first. Approve specs ready for development: `node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" set-status <file> approved --by "claude-code/<model>"` (specs are in `review` after conversion; a `draft` spec goes to `review` first, one step per call), or in the SPECLAN extension

### View Your Specs
Install the SPECLAN VS Code extension for the best viewing experience:
https://marketplace.visualstudio.com/items?itemName=DigitalDividend.speclan-vscode-extension

More info: https://speclan.net
```

## Re-Import (Incremental Conversion)

When existing specs carry BMAD provenance (step 1), read `references/re-import.md` before writing anything. In short: unlocked specs are updated in place, a locked spec gets a draft child for new behaviour and a Change Request only for changed agreed text, deprecated specs are skipped, orphans are reported and never deleted.

## Error Handling

If PRD has no Functional Requirements section:
```
Error: PRD does not contain a Functional Requirements section.

Expected: ## Functional Requirements
With subsections: ### Capability Area Name
And FR lines: FR1: [Actor] can [capability]

The PRD may be incomplete. Create or complete the PRD using:
  /bmad-bmm-create-prd
  /bmad-bmm-edit-prd
```

If PRD format is unrecognized:
```
Warning: PRD format does not match BMAD standard.

Missing: [list of missing sections]
Found: [list of found sections]

Attempting best-effort conversion from available content...
```
