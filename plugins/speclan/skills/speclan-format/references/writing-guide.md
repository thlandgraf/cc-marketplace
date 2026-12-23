# SPECLAN Writing Guide

Best practices for writing effective, maintainable specifications.

## Contents

- [Core Principles](#core-principles)
- [Writing Goals](#writing-goals)
- [Writing Features](#writing-features)
- [Writing Requirements](#writing-requirements)
- [Writing Change Requests](#writing-change-requests)
- [Common Mistakes](#common-mistakes)
- [Terminology Consistency](#terminology-consistency)
- [Review Checklist](#review-checklist)

## Core Principles

### 1. User-Focused

Write specifications from the user's perspective, not the developer's.

**Good:**
```markdown
Users can filter pets by health status to quickly find animals
ready for sale.
```

**Avoid:**
```markdown
The filterPets() function accepts a status parameter and queries
the database with a WHERE clause.
```

### 2. Implementation-Agnostic

Describe WHAT the system should do, not HOW it should be implemented. WHAT includes the product's outward interfaces (commands and flags, APIs, file formats, limits, error messages); HOW is the internals (modules, classes, internally used libraries, algorithms, schema). A prescribed platform, technology or architectural boundary is a constraint and becomes a requirement of its own. Full rule: `spec-rules.md` → WHAT, not HOW.

**Good:**
```markdown
The system prevents sale of pets in quarantine or medical hold status.
```

**Avoid:**
```markdown
Add a check in the CartService.addItem() method that throws
ValidationException if pet.status is QUARANTINE or MEDICAL_HOLD.
```

### 3. Testable

Every requirement should have clear, measurable acceptance criteria.

**Good:**
```markdown
- [ ] AC1: Given a pet with status QUARANTINE, when a user attempts to add it to cart, then the system displays error "Pet not available for sale" and the cart remains unchanged
```

**Avoid:**
```markdown
The system should handle quarantined pets appropriately.
```

### 4. Traceable

Maintain clear links between entities in the hierarchy.

```
Goal G-087 (Animal Welfare)
  └── Feature F-1049 (Pet Management)
        └── Requirement R-0001 (No quarantine sales)
```

---

## Writing Goals

Goals define strategic business objectives.

### Structure

```markdown
---
[YAML frontmatter]
---

# [Goal Title]

## Overview
[1-2 paragraphs explaining the goal's purpose and business value]

## Strategic Context
[Why this goal matters, market/business drivers]

## Success Criteria
[Measurable outcomes that indicate goal achievement]

## Contributing Features
[List of features that help achieve this goal]
```

### Tips

- Focus on business outcomes, not technical solutions
- Include measurable success criteria where possible
- Link to all contributing features
- Keep goals broad enough to encompass multiple features

### Example

```markdown
# Animal Welfare Compliance

## Overview
Enable pet stores to maintain healthy, well-cared-for animals while
ensuring compliance with local animal welfare regulations.

## Success Criteria
- **Compliance Rate**: 100% compliance with health check schedules
- **Incident Reduction**: 50% reduction in animal health incidents
- **Customer Satisfaction**: 90%+ positive feedback on pet health
```

---

## Writing Features

Features describe capabilities that deliver user value.

### Structure

```markdown
---
[YAML frontmatter]
---

# [Feature Title]

## Overview
[Brief description of what this feature does and why]

## User Story
As a **[user role]**, I want **[capability]** so that **[benefit]**.

## Scope

### In Scope
- [Key capability 1]
- [Key capability 2]

### Out of Scope
- [Explicitly excluded items]

## Key Business Rules
| Rule ID | Description |
|---------|-------------|
| [ID] | [Rule description] |

## Acceptance Criteria
- [ ] AC1: [Observable outcome that shows the feature works]
- [ ] AC2: [Another observable outcome]
```

### Tips

- One clear user story per feature
- Explicitly state what's out of scope
- Reference business rules by ID
- Name related specs in the sentence where they matter, with a link; no closing "Related" list
- Leave out what a parent feature already states
- For parent features, describe how children relate
- `## Acceptance Criteria` is required on every feature, parent features included: state its success criteria as checkbox criteria (at least one)

### Leaf vs Parent Features

**Parent features** (have child features):
- Describe the organizing container
- List child features in scope
- May have fewer requirements directly attached

**Leaf features** (no children):
- More detailed specifications
- Direct requirements attached
- Specific acceptance criteria

---

## Writing Requirements

Requirements specify conditions that must be satisfied.

### Structure

```markdown
---
[YAML frontmatter]
---

# [Requirement Title]

[One-line requirement statement]

## Rationale
[Why this requirement exists, what problem it solves]

## Business Rule Reference
- **[Rule ID]**: [Rule description]

## Acceptance Criteria

- [ ] AC1: Given [precondition], when [action], then [expected outcome]
- [ ] AC2: Given [precondition], when [action], then [expected outcome]
- [ ] AC3: Given [alternative precondition], when [action], then [expected outcome]

## Edge Cases
- [Edge case 1 and expected behavior]
- [Edge case 2 and expected behavior]
```

### Checkbox States for Acceptance Criteria

| Syntax | Meaning |
|--------|---------|
| `[ ]` | Open / unchecked |
| `[x]` | Done (confirmed by a person) |
| `[f]` | Failed |
| `[~]` | In progress |
| `[>]` | Deferred |
| `[-]` | Canceled |
| `[!]` | Important |

Agent rules: `[~]` only on evidence (a passing test, or a successful walk of the real product); `[f]` on evidence of failure; `[>]`/`[-]` only when told; `[x]`/`[!]` humans only, never an agent. Exactly these seven markers.

### Tips

- `## Acceptance Criteria` is required, with at least one checkbox criterion
- Start with a clear, one-line requirement statement
- Start each criterion with its label, `AC1: ` (`spec-rules.md` → Labels): code and tests refer to it
- Use checkbox lists for acceptance criteria; Given/When/Then reads well but is not required
- Document edge cases explicitly; an undecided one becomes `[OPEN: question?]`, never a guess
- Goals and the parent feature are known from the tree: don't list them, and don't repeat what the parent states
- Include rationale to explain the "why"

### Good Requirement Statements

```markdown
Pets in quarantine or medical hold status cannot be sold.

Users receive email notification within 5 minutes of order placement.

The system retains transaction history for a minimum of 7 years.
```

### Avoid

```markdown
The system should handle pet status appropriately.  # Too vague

Implement validation in the checkout flow.  # Implementation detail

Make sure pets can't be sold when they shouldn't be.  # Ambiguous
```

---

## Writing Change Requests

A CR changes the agreed text of a locked Feature or Requirement (new behaviour that only extends it is a draft child instead). Its body is what a later merge works into the parent.

### Structure

```markdown
---
[YAML frontmatter from render-new]
---

# [CR Title]

## Change
[What changes in the parent's agreed text: the current statement and what replaces it, or what is retired and why. User-facing behaviour only.]

## Rationale
[Why the change is needed; stays in the CR, not merged]

## Acceptance Criteria
- [ ] AC1: [New criterion the parent gains]
- [ ] AC2: [Replacing criterion] (replaces "<old criterion text, with its label>")
```

### Tips

- `## Acceptance Criteria` is required, with at least one criterion: the new criteria and the ones that replace existing parent criteria, each marked `(replaces "<old criterion text>")` with the old text quoted. On merge they join the parent's list.
- A deprecation CR (`--change-type deprecation`) says what is retired; its criteria describe the behaviour being gone (e.g. "- [ ] AC1: The pet export command no longer exists and `--help` no longer lists it"). Implementing it means removing the code.
- No `description` or `changes` frontmatter on CRs.

---

## Common Mistakes

### 1. Mixing Requirements and Implementation

**Wrong:**
```markdown
Add a validatePetStatus() method that checks the database
and throws an error if status is invalid.
```

**Right:**
```markdown
The system validates pet status before allowing sale transactions.
```

### 2. Vague Acceptance Criteria

**Wrong:**
```markdown
The system should respond quickly.
```

**Right:**
```markdown
The system responds to search queries within 500ms for 95th percentile.
```

### 3. Missing Traceability

**Wrong:**
```
speclan/requirements/R-2046-csv-import/R-2046-csv-import.md   # floating, no parent feature
```

**Right:** nest the requirement in its feature's directory; the directory is the traceability link.
```
speclan/features/F-1049-pet-management/requirements/R-2046-csv-import/R-2046-csv-import.md
```
`feature:` is a legacy-only key, never written in OKF trees.

### 4. Incomplete Edge Cases

**Wrong:**
```markdown
Users can add pets to cart.
```

**Right:**
```markdown
Users can add available pets to cart.

## Edge Cases
- Quarantined pets: Display error, block addition
- Reserved pets: Display warning, allow waitlist
- Out of stock: Display availability date
```

---

## Terminology Consistency

Maintain consistent terminology across specifications:

| Term | Use For | Avoid |
|------|---------|-------|
| User | End user of the system | Customer, Client (unless specific) |
| System | The software being specified | Application, App, Platform |
| Display | Show on screen | Render, Output, Print |
| Store | Persist data | Save, Write, Commit |
| Retrieve | Fetch data | Get, Load, Read, Query |

Create a project glossary for domain-specific terms.

---

## Review Checklist

Before finalizing a specification:

- [ ] Uses user-focused language
- [ ] Implementation-agnostic (describes WHAT, incl. outward interfaces; no internals)
- [ ] Starts with `# Title`; Features, Requirements and CRs have `## Acceptance Criteria` with at least one criterion
- [ ] All required YAML fields present
- [ ] In the right place: a part of what its parent describes, and everything above is true for it
- [ ] Contradicts no ancestor, sibling or linked spec, and repeats no ancestor's statement
- [ ] Undecided points are marked `[OPEN: …?]` or listed under `## Open Questions`; best settled before `approved`
- [ ] Acceptance criteria are testable and labelled `AC<n>: `, no number twice
- [ ] Edge cases documented
- [ ] Consistent terminology
- [ ] No ambiguous words (should, might, could, appropriate)
- [ ] Legacy `created`/`updated` as `YYYY-MM-DD` dates
- [ ] File naming follows convention
