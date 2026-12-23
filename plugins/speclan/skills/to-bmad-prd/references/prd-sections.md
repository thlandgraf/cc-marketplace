# PRD Sections

## Contents

- [Section 1: Executive Summary](#section-1-executive-summary)
- [Section 2: Success Criteria](#section-2-success-criteria)
- [Section 3: Product Scope](#section-3-product-scope)
- [Section 4: User Journeys](#section-4-user-journeys)
- [Section 5: Functional Requirements](#section-5-functional-requirements)
- [Section 6: Non-Functional Requirements](#section-6-non-functional-requirements)
- [Section 7: Project-Type Requirements (conditional)](#section-7-project-type-requirements-conditional)

## Section 1: Executive Summary

Source: `speclan/vision.md` + `speclan/mission.md` + top-level feature overview.

```markdown
## Executive Summary

{Content from vision.md, reformulated as executive summary prose.
Describe the product, who it's for, what problem it solves, and the proposed approach.
If vision.md is missing, synthesize from the feature set.}

### What Makes This Special

{Key differentiators derived from vision.md or unique aspects of the feature set.
What sets this product apart from alternatives.}
```

Keep this section concise and high-impact. Zero fluff.

## Section 2: Success Criteria

Source: Goals (`G-###`). Map each Goal to the appropriate success category based on the Goal's `source:` field or content.

**Category mapping from Goal `source:` field:**
- `source: "bmad:success-criteria:user"` → `### User Success`
- `source: "bmad:success-criteria:business"` → `### Business Success`
- `source: "bmad:success-criteria:technical"` → `### Technical Success`
- `source: "bmad:success-criteria:measurable-outcomes"` → `### Measurable Outcomes`
- No source or ambiguous → classify by content (user-facing outcomes, business metrics, technical quality)

```markdown
## Success Criteria

### User Success
{Goals focused on user outcomes. Each as a measurable statement.}

### Business Success
{Goals focused on business metrics. Each as a measurable statement.}

### Technical Success
{Goals focused on technical quality. Each as a measurable statement.}

### Measurable Outcomes
{Consolidated list of UNIQUE specific, measurable targets with clear metrics.
Format as numbered items. Use table format when metrics have clear
Target + Measurement columns.}
```

**Only include subsections that have goals.** If no Business Success goals exist, omit that subsection.

**Measurable Outcomes deduplication:** Items in Measurable Outcomes must NOT duplicate items already stated in User/Business/Technical Success subsections. If a measurable target is already listed under a specific category (e.g., "30fps sustained" in Technical Success), do NOT repeat it in Measurable Outcomes. Measurable Outcomes should consolidate targets that span categories or add metrics not covered by the category subsections.

If no Goals exist, synthesize success criteria from the feature set scope and descriptions.

## Section 3: Product Scope

Source: Features organized by scope tags + vision.md for rationale.

BMAD PRDs have rich scope sections — not just bare bullet lists. Generate a scope section with context and rationale.

```markdown
## Product Scope

### MVP Feature Set (Phase 1)

{One-paragraph rationale: what defines the MVP boundary and why.
Synthesize from vision.md + the feature set. E.g., "The minimum feature set
that delivers [core value from vision]. If [domain boundary], MVP doesn't need it."}

{Features tagged scope-mvp, listed with brief descriptions.
Format: bullet list with linked feature title — one-line summary from feature overview.
E.g., - [Core Gameplay](speclan/features/F-0471-core-gameplay/F-0471-core-gameplay.md) — alien grid, cannon, shooting, scoring
Each bullet should convey WHY this feature is MVP-essential, not just WHAT it does.}

### Post-MVP Features (Phase 2)
{Features tagged scope-growth. If none, omit this subsection entirely.}

### Vision (Phase 3)
{Features tagged scope-vision. If none, omit this subsection entirely.}
```

**When all features are MVP (no growth/vision tags):**
```markdown
### MVP Feature Set (Phase 1)

{Rationale paragraph as above.}

{Full feature list.}

> Note: All approved features are scoped to MVP. No phased post-MVP or vision features defined.
```

**Do NOT generate empty phase subsections** — only include phases that have features.

**Out of Scope subsection:** Scan feature "Out of Scope" sections and synthesize an explicit `### Out of Scope` subsection. This prevents scope creep and helps BMAD downstream agents understand boundaries.

```markdown
### Out of Scope

{Consolidated list of explicitly excluded capabilities from feature Out of Scope sections.
Group by theme. Only include items that are meaningful exclusions, not obvious ones.}
```

If no features have "Out of Scope" sections, synthesize from the scope boundary (e.g., "Features not in the 1978 original are out of scope for MVP") or omit with a note: `> No explicit out-of-scope items defined. Use /bmad-bmm-edit-prd to add scope boundaries.`

## Section 4: User Journeys

Source: Synthesized from `vision.md`, `mission.md`, feature user stories, feature scope sections, and requirement acceptance criteria.

Generate **multiple distinct journeys** (typically 3-4) covering different user interaction patterns. BMAD PRDs use rich, narrative-style journeys — not thin bullet lists.

**Journey archetypes to generate (when supported by the feature set):**

1. **Primary Success Path** — First-time user experience from discovery through core workflow to satisfying outcome. Opening Scene → Rising Action → Climax → Resolution.
2. **Return/Retention Journey** — Experienced user returning for depth, mastery, or repeated value. Shows features that reward return usage.
3. **Edge Case/Resilience Journey** — User encountering error conditions, degraded environments, or boundary situations. Shows robustness features (error handling, graceful degradation, recovery).
4. **Social/Sharing Journey** (if applicable) — User sharing or collaborating. Shows viral, distribution, or team features.

**How to synthesize journeys from SPECLAN data:**
- **Vision + Mission** → establish the user persona and emotional arc
- **Feature user stories** (As a... I want... So that...) → individual interactions to weave into narrative
- **Feature scope sections** → what's in/out determines journey boundaries
- **Requirement acceptance criteria** (Given/When/Then) → concrete interaction details
- **NFR features** → edge case and resilience journey material (terminal hygiene, graceful degradation, cross-platform)
- **Goal success indicators** → define what "success" looks like in each journey

```markdown
## User Journeys

### Journey 1: {Persona}'s {Scenario} ({Archetype})

{Rich narrative prose with named persona. BMAD's story structure:}

**Opening Scene:** {Context, motivation, entry point. Set the stage.}

**Rising Action:** {Core interactions, building engagement. Reference specific capabilities with SPECLAN links where a feature is first mentioned, e.g., "the [shields](speclan/features/F-0384-destructible-shields/F-0384-destructible-shields.md) erode under fire".}

**Climax:** {Peak moment — achievement, tension, or challenge.}

**Resolution:** {Outcome, satisfaction, next action. Emotional takeaway.}

**Reveals:** {Comma-separated list of capabilities exercised by this journey.}

### Journey 2: {Persona}'s {Scenario} ({Archetype})
{...}

### Journey 3: {Persona}'s {Scenario} ({Archetype})
{...}

### Journey Requirements Summary

| Journey | Key Capabilities Revealed |
|---------|--------------------------|
| {Journey 1 name} | {Feature areas touched, with SPECLAN links to key features} |
| {Journey 2 name} | {Feature areas touched} |
| {Journey 3 name} | {Feature areas touched} |
```

**Quality bar:** Each journey should be 100-200 words of vivid narrative prose. The persona should have a name and context. Journeys should collectively cover all major feature areas. If SPECLAN data is too thin for rich narratives, generate shorter journeys and note this for the user to refine with `/bmad-bmm-edit-prd`.

## Section 5: Functional Requirements

Source: Requirements (`R-####`) from non-NFR features, grouped by their parent Feature (= Capability Area).

```markdown
## Functional Requirements

{N} functional requirements across {M} capability areas. Each traces to MVP capabilities and user journeys above.

### {Parent Feature Title} ([F-####](speclan/features/F-####-name/F-####-name.md))

- **FR1:** {Actor} can {capability} ([R-####](speclan/features/.../requirements/R-####-name/R-####-name.md))
- **FR2:** {Next requirement} ([R-####](speclan/...))
- **FR3:** ...

### {Next Parent Feature Title} ([F-####](speclan/features/...))
- **FR4:** ... ([R-####](speclan/...))
- **FR5:** ... ([R-####](speclan/...))
```

**Preamble line:** Include a count summary (e.g., "55 functional requirements across 9 capability areas.") before the first capability area heading. This helps reviewers quickly assess density.

**FR formatting rules (BMAD standard):**
- Format: `**FR#:** [Actor] can [capability] [context/constraint if needed] ([R-####](speclan/path/to/requirement.md))`
- **SPECLAN traceability link:** Each FR line ends with a markdown link to the source SPECLAN requirement file. The link path is relative to project root. Capability area headers link to the parent feature file.
- **Implementation-agnostic: describe WHAT, not HOW.** Use the exact language from the SPECLAN requirement. Do NOT introduce technology names, tool names, or implementation details that are not present in the SPECLAN source. **Preserve** examples and specifics that already exist in the SPECLAN source (e.g., if the spec says "package runner (e.g., npx)", keep the example). Only prevent **adding** new implementation details not in the source. If it says "local file", do NOT specify "JSON file" unless the source says so.
- Each FR is testable and specific
- Number FRs sequentially across all capability areas (FR1, FR2, ... FRN)
- Group by capability area (parent feature), not by technology layer

**NFR features (tagged `nfr`) go to Non-Functional Requirements section, not here.**

**Capability area balancing:** When a parent feature has many requirements (roughly >15 FRs), the capability area becomes hard to review. If the parent feature has child features, split the capability area into sub-areas using child feature titles as `### Sub-Area` headings under the parent `### Area` heading. This creates a natural grouping like:

```markdown
### Core Gameplay ([F-0471](speclan/features/F-0471-core-gameplay/F-0471-core-gameplay.md))

#### Alien Grid & Rendering ([F-0492](speclan/features/.../F-0492-alien-grid-movement/F-0492-alien-grid-movement.md))
- **FR1:** ... ([R-####](speclan/...))
- **FR2:** ... ([R-####](speclan/...))

#### Player Controls & Movement ([F-0159](speclan/features/.../F-0159-player-cannon-movement/F-0159-player-cannon-movement.md))
- **FR3:** ... ([R-####](speclan/...))
```

Only split when there are child features to use as natural grouping boundaries. Do not artificially split a flat feature.

## Section 6: Non-Functional Requirements

Source: Features/Requirements tagged `nfr`.

```markdown
## Non-Functional Requirements

{N} non-functional requirements across {M} categories.{Optional: note omitted categories, e.g., "Security, scalability, and integration are intentionally omitted — they don't apply to [reason]."}

### {NFR Category Title} ([F-####](speclan/features/F-####-name/F-####-name.md))

- **NFR1:** {Specific, measurable criterion with measurement method} ([R-####](speclan/...))
- **NFR2:** {Next criterion} ([R-####](speclan/...))

### {Next NFR Category Title} ([F-####](speclan/...))

- **NFR3:** ... ([R-####](speclan/...))
```

**NFR formatting rules (BMAD standard):**
- Format: `**NFR#:** [measurable criterion] ([R-####](speclan/path/to/requirement.md))` — use `NFR#:` prefix with sequential numbering across all categories (NFR1, NFR2, ... NFRN)
- **SPECLAN traceability link:** Each NFR line ends with a markdown link to the source SPECLAN requirement file. NFR category headers link to the parent NFR feature file.
- Each NFR must be specific, measurable, and include a measurement method or threshold
- Number sequentially across all NFR categories (not restarting per category)
- Use the SPECLAN requirement's language — do NOT introduce implementation details

Only include NFR categories that have actual requirements. Common BMAD categories:
- Performance
- Security
- Scalability
- Cross-Platform Compatibility
- Robustness
- Usability
- Accessibility

If no NFR-tagged features exist, omit this section entirely rather than generating placeholder content.

## Section 7: Project-Type Requirements (conditional)

Source: BMAD config `classification.projectType` from `_bmad/bmm/config.yaml` + SPECLAN features/requirements that describe project-type constraints.

```bash
PROJECT_TYPE=$(yq -r '.classification.projectType // empty' _bmad/bmm/config.yaml 2>/dev/null)
```

If a project type is detected, generate the appropriate section:

| projectType | PRD Section |
|---|---|
| `cli` or `cli_tool` | `## CLI Tool Requirements` |
| `web` | `## Web App Requirements` |
| `api` | `## API Requirements` |
| `mobile` | `## Mobile App Requirements` |

Look for SPECLAN features whose titles or tags suggest project-type constraints (e.g., features tagged `cli-tool`, `cli-constraints`, `web-constraints`, or features with titles like "CLI Tool Constraints").

**When a project-type feature is found, generate a RICH section — not just FR lines.** BMAD's project-type sections contain narrative context, interaction models, and compatibility details that downstream agents (architect, PM) rely on. Read the feature's body content (Overview, Scope, Success Criteria) and its requirements to reconstruct:

**For CLI projects (`## CLI Tool Requirements`):**
```markdown
## CLI Tool Requirements

{Opening paragraph from feature overview: what kind of CLI tool this is,
how it differs from typical CLIs (e.g., full-screen interactive vs pipeline tool).}

### Command Structure
{Reconstruct from requirements: flags, options, subcommands (or lack thereof).
Show the command usage pattern.}

### {Interaction Model}
{From feature scope and requirements: input handling, output format,
terminal takeover behavior, restoration requirements.}

### {Data/State} (if applicable)
{From requirements mentioning persistence, storage, or state management.
Describe format, location patterns, error handling.}

### {Platform Compatibility} (if applicable)
{From cross-platform features/requirements: supported platforms,
known limitations. Use table format when multiple platforms listed.}
```

**For Web/API/Mobile projects, follow a similar pattern:**
- Web: responsive design, browser compatibility, progressive enhancement, accessibility
- API: endpoint structure, authentication, versioning, rate limits
- Mobile: platform support, offline behavior, push notifications, native integration

**Subsection headings are derived from the feature's actual content** — use what the SPECLAN data supports. If the feature only has a thin Overview and 3-4 requirements, generate a shorter section with just the context paragraph and FRs. Do NOT fabricate subsections without source data.

**FRs in project-type sections use the same `FR#:` sequential numbering** continuing from the Functional Requirements section. Each FR line includes a SPECLAN traceability link, same as in the Functional Requirements section. Inline prose references to requirements or features should also include SPECLAN links (e.g., "supports `--no-audio` ([R-0474](speclan/...))").

If no project-type features exist but the project type is known, add a placeholder note:

```markdown
## {Project Type} Requirements

> Project type detected from BMAD config. No project-type-specific constraints defined in SPECLAN.
> Use /bmad-bmm-edit-prd to add project-type requirements.
```

If no project type is configured, omit this section entirely.
