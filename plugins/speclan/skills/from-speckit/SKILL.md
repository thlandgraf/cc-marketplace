---
name: from-speckit
description: >-
  Imports speckit specifications (specs/###-phase/spec.md) into a SPECLAN tree
  as goals, features and requirements, and re-imports later changes.
argument-hint: "[speckit directory]"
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

# SPECLAN From-Speckit

Convert speckit phase-based specifications to SPECLAN hierarchical format.

## Prerequisites

This skill requires understanding of both formats:

**Speckit Format** (source):
- Located in `specs/` directory
- Numbered directories: `###-phase-name/`
- `spec.md` with bold markdown metadata
- User stories with priorities (P1-P4), optionally grouped into PART sections
- Functional requirements (FR-###)
- Success criteria (SC-###)

**SPECLAN Format** (target):
- Located in `speclan/` directory
- Entity hierarchy: Goal → Feature → Child Feature → Requirement
- YAML frontmatter with proper IDs (G-###, F-####, R-####)
- Directory-based storage with `change-requests/` subdirectories

## Instructions

### 0. Check the Spec Tree Format

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" --state
```

- `speclan` (legacy) or `okf`: continue. **Every file is written as `speclan-format` → `references/converting.md` describes** (the SPECLAN frontmatter helper, which writes the tree's own format). Read it now.
- `half-migrated` / `update-required`: stop before doing any work and quote `data.message`.
- `empty` / not found: ask whether to start a spec tree; if yes, `node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" init-tree --root ./speclan` (new trees are OKF).

### 1. Choose the Import Mode

The speckit plugin is not required. Don't look for it; read the `spec.md` files directly.

Read every spec once with `read-many` (converting.md §5) and pick the mode:
- **No specs yet:** first import, steps 2-13.
- **Specs with speckit provenance:** re-import (see Re-Import below).
- **Specs, but none from speckit:** additive import. Don't ask about overwriting. Create new specs only: never update, overwrite or orphan an existing spec. Before writing, search existing titles and bodies for the same behaviour. Still create the new specs, and list each overlap in the summary with both rules side by side. Where the two contradict each other, the new spec carries the point as `[OPEN: …?]`, not as a rule (converting.md §2). For a locked overlap, propose a change request or a draft child under it; don't file it.

### 2. Locate Speckit Specs

Find speckit specifications:
- Default: `specs/` in project root
- Or use provided directory argument
- Look for numbered directories with `spec.md` files

### 3. Parse Speckit Format

For each `spec.md` file, extract:

**Metadata:**
- Feature Branch name
- Created date
- Status
- Input source

**Content:**
- User stories (with priorities P1-P4)
- PART sections (if present)
- Functional requirements (FR-###)
- Success criteria (SC-###)
- Acceptance scenarios (Given/When/Then)
- Key entities and business rules
- Assumptions and constraints

### 4. Map to SPECLAN Entities

Convert speckit elements to a **3-level hierarchy**:

| Speckit Element | SPECLAN Entity |
|-----------------|----------------|
| Phase (###-name) | Parent Feature (F-####) |
| User Story / PART section | Child Feature (F-####), nested under parent |
| Functional Requirement (FR-###) | Requirement (R-####), under the child feature |
| Success Criterion (SC-###) | `## Acceptance Criteria` in the parent feature body (one checkbox per criterion) |
| Priority (P1-P4) | `priority-p#` tag on child feature and its requirements |
| Acceptance Scenario (Given/When/Then) | `## Acceptance Criteria` in the requirement body (derive at least one from the FR when it has no scenario) |

**CRITICAL RULES:**

1. **DO NOT add back-references.** No `## Source` sections linking to speckit files.

2. **All generated entities end in `review`** — converted specs are ready for review, not initial drafts. They are created as `draft` and moved with `set-status <file> review` (converting.md §3).

3. **Every file body MUST start with `# Title`** — H1 heading matching the frontmatter `title` field. No content before it. Subsequent sections use `## Heading` (H2) and below.

4. **Directory and file names must be clean** — Names must match pattern `{PREFIX}-{digits}-{kebab-slug}`. No curly braces, spaces, quotes, or other special characters.

5. **DO NOT carry over speckit identifiers** into SPECLAN specs. No FR-###, SC-###, US-N, or PART A/B/C references. SPECLAN entities have their own identity. Describe functional requirements in plain language as numbered items instead.

6. **DO NOT create template directories.** The skill generates `goals/` and `features/` trees only.

7. **Requirements use directory-based storage** — Each requirement is a directory containing its .md file: `requirements/R-ZZZZ-slug/R-ZZZZ-slug.md`. NEVER store requirements as flat files like `requirements/R-ZZZZ-slug.md`.

8. **IDs come from the helper** — `render-new` mints each ID collision-free against what is on disk, so create one spec at a time. Never generate IDs yourself.

9. **WHAT, not HOW** (`speclan-format` → `references/spec-rules.md` → WHAT, not HOW). This applies to ALL entities including goals and success indicators.
   - **Strip internals**: modules, classes, internally used libraries and frameworks, algorithms, database schema, source file paths, internal architecture. Rewrite them as the user-visible outcome.
   - **Keep outward interfaces**: commands and flags, APIs, file formats and configuration files a user handles, limits, error messages, and domain standards that ARE the requirement (e.g., "ANSI colors", "Unicode block elements").
   - **Keep constraints, as requirements**: a platform, runtime, technology or architectural boundary the speckit spec or plan *prescribes* (e.g. "must run on Node.js 20+") becomes a requirement of its own, not a detail woven into functional text.

10. **No empty child features** — Every child feature MUST have at least one requirement. If a speckit user story or PART section has no FRs, either: (a) decompose the scope items into individual requirements, or (b) merge into a sibling child feature. Never create a child feature without requirements, and never start a `requirements:` list (the filesystem says it; converting.md §4).

11. **Only what the source says.** Fill a section only with what spec.md states. Out of Scope lists only exclusions the source names (or a sibling spec of this import that covers it); otherwise leave it out. A derived criterion restates the FR. A rule you infer (a limit, an edge case, a concurrency case) is never written as a rule: put the question into the spec (`[OPEN: …?]` or `## Open Questions`, converting.md §2) and list it in the summary.

### 5. Identify Child Feature Groupings

Before generating files, analyze each spec.md to identify child feature boundaries:

**Pattern A: PART sections** (e.g., "PART A: Product Separation", "PART B: Contact Roles")
- Each PART becomes one child feature
- User stories within the PART contribute to the child feature's description
- FRs within the PART become requirements under that child feature

**Pattern B: User stories without PARTs** (e.g., US1-US7 at top level)
- Group user stories by functional domain (authentication, data management, workflow, etc.)
- Each group becomes one child feature
- For larger phases aim for 3-7 child features per parent (not 1:1 user story to feature)
- When in doubt, group by P1/P2/P3 priority tiers

### 6. IDs

`render-new` mints IDs (end-biased among siblings, collision-checked against the whole tree). Work top-down, one spec at a time: parent features, then each parent's child features, then each child feature's requirements, then goals.

### 7. Determine Owner

`OWNER` is the git author of the speckit `spec.md`, else the current git user; ask if both are empty. Never an agent name or a placeholder. Resolve it as converting.md shows.

### 8. Generate SPECLAN Files

Write files **top-down**: all parent features first, then child features, then requirements; each level must be on disk before rendering the next (`render-new --parent`). Body file, title quoting and the `render-new --write` call follow converting.md ("Body text and titles", §2): one render-new per Bash call, never a script that writes spec files.

**Templates:** if `speclan/templates/<goals|features|requirements>/` holds a template that fits an entity, its sections are the body; pass `--template <file>` with it (converting.md §2). Put each section listed below into the template's matching section (the user story goes into its `## User Stories`) and never add a second section for the same content. Only `# Title` and `## Acceptance Criteria` are required either way.

#### Parent Feature (one per speckit phase)

```
render-new --write --type feature --title '<from speckit Feature Branch name>' --owner "$OWNER" --by "$BY"
  --source "speckit:001-phase-name=repo:<path>/spec.md"      # legacy id; OKF: speckit-001=repo:<path>/spec.md
  --tags phase-N [--depends-on <previous phase's parent feature ID>]   # no --depends-on for the first phase
then, once per level: set-status <file>… review
```

**Directory layout** (the helper creates it; shown for orientation):

```
speclan/features/F-XXXX-slug/
├── F-XXXX-slug.md              ← parent feature file
├── F-YYYY-child-1/             ← child feature (sibling of parent .md)
│   ├── F-YYYY-child-1.md
│   └── requirements/
│       └── R-ZZZZ-req/
│           └── R-ZZZZ-req.md
└── F-YYYY-child-2/             ← another child feature
    └── ...
```

**IMPORTANT: Child feature directories are SIBLINGS of the parent .md file, NOT nested inside a subdirectory named after the parent.**

Anti-pattern (WRONG — double-nesting):
```
F-XXXX-slug/F-XXXX-slug/F-YYYY-child/  ← NEVER do this
```

**Body content:** Must start with `# Title`. Then: Overview, Scope (Out of Scope only per rule 11), Key Entities (only when the source names them), and `## Acceptance Criteria`: the phase's success criteria restated as checkbox criteria (at least one).

#### Child Feature (one per User Story group or PART section)

```
render-new --write --type feature --parent <parent feature ID> --title '<User Story title or PART name>' --owner "$OWNER" --by "$BY"
  --source "speckit:001-phase-name:part-a=repo:<path>/spec.md"   # or :us1-us3; OKF: speckit-001-part-a / speckit-001-us1-us3
  --tags priority-p1
then, once per level: set-status <file>… review
```

**Directory:** `speclan/features/F-XXXX-parent/F-YYYY-child/`
**Body content:** Must start with `# Title`. Then: the user story (As a... I want... so that...), once, Scope, Business Context, and `## Acceptance Criteria` (the story's acceptance scenarios or independent test, at least one criterion).

#### Requirement (one per FR or logical FR group)

```
render-new --write --type requirement --parent <child feature ID> --title '<descriptive title — no speckit FR numbers>' --owner "$OWNER" --by "$BY"
  --source "speckit:001-phase-name:FR-001=repo:<path>/spec.md"   # OKF: speckit-001-fr-001
  --tags priority-p1
then, once per level: set-status <file>… review
```

**Directory:** `speclan/features/F-XXXX-parent/F-YYYY-child/requirements/R-ZZZZ-slug/R-ZZZZ-slug.md`

Requirements use **directory-based storage** (the helper writes it this way):
```
CORRECT:  requirements/R-ZZZZ-slug/R-ZZZZ-slug.md
WRONG:    requirements/R-ZZZZ-slug.md  ← flat file, NEVER do this
```

**Body content:** Must start with `# Title`. Then: Description (plain language, no FR-### references), `## Acceptance Criteria` with at least one criterion: the matching acceptance scenarios, or derived from the FR's statement when there are none. Each acceptance criterion MUST be a single `- [ ]` line; a Given/When/Then criterion keeps its parts on that line, separated by semicolons (e.g., `- [ ] AC1: **Given** X; **When** Y; **Then** Z`). Multi-line format breaks markdown checkbox rendering.

### 9. Capture Phase Dependencies

Speckit phases build sequentially (001 → 002 → 003...).

For each parent feature derived from phase N > 1:
- Name the parent feature ID of phase N-1 with `--depends-on` (the key is `depends-on` in both formats)
- If a phase explicitly references entities from a non-adjacent phase, add that dependency too

```yaml
# Parent feature for Phase 003
depends-on:
  - F-XXXX  # Phase 002 parent feature ID
```

### 10. Create Goals

After all features and requirements are generated, give each parent feature a goal:

0. **Use an existing goal that fits.** Read the existing goals first. When one fits a parent feature, link it (step 3) and create no new goal for that feature. Create a goal only for parent features that no existing goal covers.

1. **Group the remaining parent features by strategic theme.** Look for natural business domains across the phases (e.g., "Installation Workflow Management", "Multi-Tenant Platform", "Energy Analysis").

2. **Create one Goal per theme:**

```
render-new --write --type goal --title '<strategic theme name>' --owner "$OWNER" --by "$BY"
  --source "speckit:goal-theme-slug=repo:<speckit specs dir>"   # OKF: speckit-goal-<slug>
then: set-status review
```

Body content: Must start with `# Title`. Then: Overview (1-2 paragraphs on what this goal achieves and why), Success Indicators (measurable outcomes derived from contributing features' success criteria), Contributing Features (linked list).

3. **Link goals and features** (frontmatter-only edits, converting.md §4): the goal on each parent feature (`goals` / `x-speclan-goals`; sub-features inherit), and the contributing parent features on the goal (`contributors` / `x-speclan-contributors`). This is also how an existing goal, locked or not, gets the new feature.

### 11. Create Vision and Mission (only if missing)

Create `speclan/vision.md` or `speclan/mission.md` only when that file does not exist. Never rewrite an existing one. If the import does not fit what it says, note that in the summary. They are created LAST because the full picture is needed.

**Vision** (`speclan/vision.md`):
```markdown
# Vision

[One paragraph: the aspirational future state the product enables.
Derived from the full set of goals and features. Forward-looking, inspirational.]
```

**Mission** (`speclan/mission.md`):
```markdown
# Mission

[One paragraph: what the product does, for whom, and how it delivers value.
Derived from the scope sections across all parent features. Present-tense, concrete.]
```

### 12. Cross-Link Entities

After the full specification tree exists on disk, scan all generated files and insert inline relative markdown links wherever one spec's prose mentions functionality defined in another spec. Edit only the files this import created. They are new, so no backup copy, `stamp-generated` or `updated` change (those are for re-import updates of existing specs). Then finish per converting.md §6 (OKF `index-rebuild`, tree check).

**Step 1 — Build entity index:**

Collect all generated entities into a lookup table:

```
{ title (lowercase) → relative file path from speclan/ }
{ slug keywords → relative file path from speclan/ }
```

For each entity, index:
- Full title (e.g., "Contact Roles")
- Significant title fragments (e.g., "product separation", "billing workflow")
- Do NOT index generic words ("Core", "System", "Management")

**Step 2 — Scan and link:**

For each generated `.md` file, scan the **body content only** (below the closing `---` of frontmatter):
- Match mentions of other entities' titles or key phrases (case-insensitive)
- Replace the **first occurrence** in each file with a relative markdown link
- Compute the relative path from the current file's directory to the target file

**Rules:**
- **First mention only** — link the first occurrence per target per file, not every mention
- **No self-links** — never link an entity to its own file
- **Body only** — never modify frontmatter or the `# Title` H1 heading
- **Don't nest links** — skip text already inside a markdown link `[...](...)`
- **Relative paths** — always use relative paths, never absolute
- **Parent ↔ child links** — parent feature bodies that mention child features should link to them, and vice versa
- **Goal ↔ feature links** — goal "Contributing Features" lists should link to the feature files
- **Cross-feature links** — "Out of Scope" sections that reference other features are prime link targets

**Step 3 — Verify:**
- Spot-check 3-5 files to confirm links resolve correctly
- Confirm no links appear inside frontmatter
- Confirm no self-links

### 13. Output Summary

```
## Conversion Complete

Converted [X] speckit phases to SPECLAN hierarchical format.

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
    └── F-XXXX-phase-name/
        ├── F-XXXX-phase-name.md
        ├── F-YYYY-child-feature-1/
        │   ├── F-YYYY-child-feature-1.md
        │   └── requirements/
        │       └── R-ZZZZ-description/
        │           └── R-ZZZZ-description.md
        └── F-YYYY-child-feature-2/
            └── ...

### Open Questions
- Overlaps with existing specs (both rules, proposed CR or draft child)
- Rules the source implies but doesn't state (not written into the specs)

### Next Steps
1. Review converted specifications
2. Review goal groupings and adjust if needed
3. Adjust child feature groupings if needed
```

## Re-Import (Incremental Conversion)

When existing specs carry speckit provenance (step 1), read `references/re-import.md` before writing anything. In short: unlocked specs are updated in place, a locked spec gets a draft child for new behaviour and a Change Request only for changed agreed text, deprecated specs are skipped, orphans are reported and never deleted.

## Error Handling

If speckit directory not found:
```
Error: No speckit specifications found.

Expected location: specs/
Expected format: ###-phase-name/spec.md

Verify speckit specs exist before running this skill.
```
