# Parsing BMAD Artifacts

## Contents

- [3. Parse BMAD PRD](#3-parse-bmad-prd)
- [4. Parse BMAD Epics (if available)](#4-parse-bmad-epics-if-available)
- [5. Parse BMAD Architecture (if available)](#5-parse-bmad-architecture-if-available)

### 3. Parse BMAD PRD

Read the PRD document and extract structured content:

**3a. Detect BMAD PRD format:**
- Check for `## Functional Requirements` section
- Check for `FR` pattern lines (e.g., `FR1:`, `FR2:`, `- FR1:`)
- Check for YAML frontmatter with `workflowType: 'prd'`

**3b. Extract Executive Summary:**
- Find `## Executive Summary` section
- Extract product vision, target users, problem statement
- Find `### What Makes This Special` subsection if present
- This feeds `vision.md` and `mission.md` when they are missing (step 12)

**3c. Extract Success Criteria:**
- Find `## Success Criteria` section
- Parse whatever `###` subsections exist — common ones include `### User Success`, `### Business Success`, `### Technical Success`, `### Measurable Outcomes`, but not all PRDs have every subsection. Parse all found subsections.
- `### Measurable Outcomes` may use either bullet list or table format (`| Metric | Target | Timeframe |`). Parse both formats.
- Each subsection with measurable outcomes becomes a Goal. If a subsection is absent, skip it — do not synthesize missing categories.

**3d. Extract Product Scope:**
- BMAD PRDs may contain **both** `## Product Scope` (brief feature list by phase) and `## Project Scoping & Phased Development` (detailed phased breakdown with descriptions). Check for both sections.
- If both exist, prefer `## Project Scoping & Phased Development` as the authoritative source — it typically contains richer phase descriptions and feature groupings. Use `## Product Scope` only as a fallback.
- Parse MVP, Growth, Vision phase boundaries from `### MVP (Phase 1)` / `### Post-MVP (Phase 2)` / `### Vision (Phase 3)` subsections (or similar heading patterns).
- Extract feature lists per phase for scope tagging

**3e. Extract Functional Requirements:**
- Find `## Functional Requirements` section
- Parse capability area headers (`### Capability Area Name`)
- Extract individual FRs within each area
- FR format: `FR#: [Actor] can [capability] [context/constraint]` or `- FR#: description`
- Each capability area becomes a Parent Feature
- Each FR becomes a Requirement under its capability area's Feature
- **Detect developer-infrastructure FRs:** FRs where the actor is "Project" or "Build system" (not "System", "Player", or "User") typically describe developer tooling — code organization, linting, test coverage, type checking, naming conventions, architectural boundaries. These are NOT user-facing capabilities. Flag them for reclassification as NFRs under a "Code Quality" category (see step 6).

**3f. Extract Non-Functional Requirements:**
- Find `## Non-Functional Requirements` section
- Parse category headers: `### Performance`, `### Security`, `### Scalability`, `### Accessibility`, `### Integration`
- Each NFR category with requirements becomes a Feature tagged `nfr`
- Individual NFR items become Requirements

**3g. Extract User Journeys (optional):**
- Find `## User Journeys` section
- Parse journey narratives per user type
- Store as context in parent feature descriptions

**3h. Extract Project-Type Requirements:**
- Grep the PRD for project-type-specific sections: `## CLI Tool Requirements`, `## Web App Requirements`, `## API Requirements`, `## Mobile App Requirements`.
- These sections contain additional requirements specific to the project type (e.g., CLI command structure, terminal compatibility, responsive design needs).
- **When a project-type section is found, it MUST produce a dedicated parent feature** (e.g., "CLI Tool Constraints", "Web App Constraints") tagged with the project type (e.g., `cli-tool`) and `scope-mvp`. This feature uses flat structure (requirements directly under parent).
- Parse individual requirements from the section. Each testable requirement becomes a SPECLAN requirement under the project-type parent feature.
- If the section contains only design guidelines (not individually testable), store the entire section as the parent feature's body content — but still create the parent feature as a container, with at least one acceptance criterion derived from the guidelines.
- A prescribed platform, runtime or technology in such a section is a constraint: it becomes a requirement of its own (spec-rules.md → WHAT, not HOW).
- **Do NOT silently skip this step.** If a project-type section exists in the PRD but produces zero entities, report it in the output summary as a warning.

### 4. Parse BMAD Epics (if available)

If an epics document is found:

**4a. Parse FR Coverage Map (authoritative FR-to-Epic mapping):**
- Find `### FR Coverage Map` section in the epics document. This section maps each FR to its Epic, e.g.:
  ```
  - FR1: Epic 2 — Alien grid rendering
  - FR2: Epic 3 — Player movement system
  ```
- Parse every line matching pattern `FR\d+:\s+Epic\s+(\d+)` to build an FR-to-Epic lookup table.
- **This is the authoritative source** for which FRs belong to which Epic. Do NOT rely on name-matching between PRD capability area headers and epic titles — they frequently cross boundaries (e.g., an FR under "Game Rendering" in the PRD may be mapped to "Epic 5: Physics System" in the coverage map).
- If no FR Coverage Map section exists, fall back to name-matching between capability areas and epic titles.

**4b. Parse Requirements Inventory (optional):**
- Find `### Requirements Inventory` or `## Requirements Inventory` section.
- This section lists all requirement types: `#### Functional Requirements (FR)`, `#### Non-Functional Requirements (NFR)`, `#### Additional Requirements (AR)`, `#### UX Requirements (UX)`.
- Use this as a cross-reference to verify all requirements are captured.

**4c. Extract Epic structure:**
- Parse `## Epic N: Title` sections
- Extract epic goal descriptions
- Parse `### Story N.M: Title` subsections

**4d. Extract User Stories:**
- Parse story format: `As a [user_type], I want [capability], So that [value_benefit]`
- Extract BDD Acceptance Criteria: `Given/When/Then/And` blocks

**4e. Extract Additional Requirements (AR# and UX#):**
- Find `### Additional Requirements` section within the epics document.
- Parse `#### Architecture-Derived (AR)` subsection for AR# entries (e.g., `AR1: Description`).
- Parse `#### UX-Derived (UX)` subsection for UX# entries (e.g., `UX1: Description`).
- These requirements are **not present in the PRD** — they are generated during epic breakdown and represent architecture-driven and UX-driven additions.
- Each AR# and UX# becomes a SPECLAN Requirement. Assign them to the most relevant parent feature based on their description context. If an AR/UX entry references a specific epic, use the FR Coverage Map logic to place it under that epic's feature.
- Strip AR#/UX# prefixes just like FR# prefixes — SPECLAN entities have their own identity.

**4f. Merge with PRD data:**
- Use the **FR Coverage Map** (from step 4a) to assign each FR to its Epic. Each Epic becomes a Parent Feature; FRs assigned to that Epic become Requirements under it.
- If the FR Coverage Map assigns FRs from multiple PRD capability areas to the same Epic, merge them — the Epic grouping takes precedence over PRD capability area grouping when epics are available.
- Epic stories become Child Features under the matching Parent Feature.
- Story acceptance criteria become Requirement acceptance criteria.
- If an epic has no PRD match (e.g., infrastructure-only epic), create a new Parent Feature from the epic.
- FRs not covered by the FR Coverage Map become Requirements under their original PRD capability area feature.

### 5. Parse BMAD Architecture (if available)

If an architecture document is found:

**5a. Extract additional NFRs:**
- Parse `## Core Architectural Decisions` for decision-derived requirements
- Parse NFR-related sections for measurable criteria not in the PRD

**5b. Extract project context:**
- Note technology stack and patterns for tag context. Internal design (modules, patterns, libraries used internally) stays out of the specs; a technology, platform or boundary the project prescribes becomes a constraint requirement (rule 9).
