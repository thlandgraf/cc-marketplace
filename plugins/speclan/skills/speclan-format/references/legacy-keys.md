# SPECLAN Entity Field Reference

Complete YAML frontmatter field reference for all SPECLAN entity types (legacy format). The format-neutral rules (body sections, criteria, links, artifacts, edit modes, retiring) are in `spec-rules.md`. Write new files with `render-new`, never by hand; these tables are for reading and for frontmatter-only edits.

## Contents

- [Common Fields (All Entities)](#common-fields-all-entities)
- [Goal (G-###)](#goal-g-)
- [Feature (F-####)](#feature-f-)
- [Requirement (R-####)](#requirement-r-)
- [Template (UUID v4)](#template-uuid-v4)
- [ChangeRequest (CR-####)](#changerequest-cr-)
- [Field Validation Rules](#field-validation-rules)

## Common Fields (All Entities)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Entity ID in type-specific format |
| `type` | string | Yes | Entity type identifier |
| `title` | string | Yes | Human-readable title |
| `status` | string | Yes (not on templates) | Current lifecycle status |
| `owner` | string | Yes | The responsible human: `git config user.email` |
| `created` | `YYYY-MM-DD` | Yes | Creation date |
| `updated` | `YYYY-MM-DD` | Yes | Date of the last content change (body or criterion text); not for status moves, ticks, frontmatter-only edits or content-neutral repairs |
| `tags` | string[] | No | Classification tags |
| `source` | string | No | Import provenance (e.g., `"bmad:FR23"`, `"speckit:001:FR-001"`). Set by converters on import. Enables re-import matching. |

### Status Values

```
draft | review | approved | in-development | under-test | released | deprecated
```

### Type Values

```
goal | feature | requirement | template | change-request
```

`changeRequest` is the older spelling of `change-request`, still read. The helper's `--type changeRequest` is fine; it writes `change-request`.

---

## Goal (G-###)

Strategic objectives that features contribute to achieving.

### Goal-Specific Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `contributors` | FeatureId[] | No | Features naming this goal in their own `goals`; derived from `Feature.goals` and kept in line with it |
| `features` | FeatureId[] | No | Legacy form of `contributors`: read like it, never write it |

### Example Goal

```yaml
---
id: G-292
type: goal
title: Comprehensive Pet Retail Operations
status: draft
owner: owner@store.example
created: '2025-12-29'
updated: '2025-12-29'
contributors:
  - F-1049
  - F-2247
  - F-3344
---
```

---

## Feature (F-####)

Capabilities that deliver value to users. Features form a hierarchical tree.

### Feature-Specific Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `goals` | GoalId[] | No | Goals this feature serves; the authoritative side of the goal link. Top-level features name goals; sub-features inherit them. Empty is fine |
| `requirements` | RequirementId[] | No | Informal child list; never start one, append the new child's ID where one exists. The filesystem wins |
| `features` | FeatureId[] | No | Sub-feature list; same rule as `requirements` |

`bundlePath` is not part of the format: readers ignore it, never write it.

### Feature Hierarchy

Features nest via directory structure:

```
features/
└── F-1049-pet-management/          # Parent feature
    ├── F-1049-pet-management.md
    └── F-1200-pet-health/          # Child feature
        └── F-1200-pet-health.md
```

### Example Feature

```yaml
---
id: F-1049
type: feature
title: Pet Management
status: draft
owner: manager@store.example
created: "2025-12-29"
updated: "2025-12-29"
goals:
  - G-292
  - G-087
---
```

---

## Requirement (R-####)

Specific conditions that must be satisfied by a feature.

### Requirement Storage

Requirements use **directory-based storage** (like features):

```
features/F-####-parent/requirements/
└── R-2046-health-check/
    ├── R-2046-health-check.md    # Requirement file
    └── change-requests/           # CRs for this requirement
```

### Requirement-Specific Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `feature` | FeatureId | No | Legacy, optional: the parent feature. The directory is the parent and wins; new files don't need it |

### Example Requirement

```yaml
---
id: R-2046
type: requirement
title: Pets in quarantine or medical hold cannot be sold
status: draft
owner: jane.doe@example.com
created: "2025-12-29"
updated: "2025-12-29"
---
```

---

## Template (UUID v4)

Reusable specification templates, stored as `templates/<goals|features|requirements>/<slug>.md`. Templates have no `status` and no lifecycle; `title` ≤100 characters.

### Template-Specific Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `templateFor` | string | No | Entity type it applies to: goal, feature, requirement |
| `description` | string | No | Template description |
| `sections` | string[] | No | Template sections/headings |
| `isSystemTemplate` | boolean | No | Built-in vs custom template |

### Example Template

```yaml
---
id: "bf5cb38b-7417-4063-b82b-ab5ab185f512"
type: template
title: Basic Feature
owner: jane.doe@example.com
created: "2025-12-27"
updated: "2025-12-27"
description: Simple feature template with overview and scope sections
isSystemTemplate: true
templateFor: feature
---
```

---

## ChangeRequest (CR-####)

Proposed modifications to the text of a locked Feature or Requirement (never a Goal). The owner is whoever files the CR. Body: `# Title`, a section describing the change, `## Acceptance Criteria` (see `writing-guide.md`).

### ChangeRequest-Specific Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `parentId` | string | Yes | ID of entity being modified |
| `parentType` | string | Yes | Type of entity being modified |
| `changeType` | string | Yes | enhancement, bugfix, breaking, deprecation, documentation, artifact (informal) |
| `description` | string | No | Not used on CRs; never write it |
| `changes` | string | No | Historical, optional; never write it |
| `closedReason` | string | No | Why the CR was dropped/rejected |
| `supersededBy` | CRId | No | Superseding CR ID |
| `mergedAt` | date | No | When the CR was merged (released) |
| `mergedBy` | string | No | Who applied the CR |

### ChangeRequest Status Values

Change Requests use the **same lifecycle as every other entity**:

```
draft | review | approved | in-development | under-test | released | deprecated
```

> The legacy CR-only statuses `pending`, `merged`, and `closed` are retired.
> Map any old data: `pending` → `draft`, `merged` → `released`, `closed` → `deprecated`.

### Example ChangeRequest

```yaml
---
id: CR-0001
type: change-request
title: Add microchipping validation to pet sales
status: draft
owner: jane.doe@example.com
created: "2025-12-29"
updated: "2025-12-29"
parentId: R-0001
parentType: requirement
changeType: enhancement
---
```

---

## Field Validation Rules

### ID Formats

| Entity | Pattern | Regex |
|--------|---------|-------|
| Goal | G-### | `^G-\d{3}$` |
| Feature | F-#### | `^F-\d{4}$` |
| Requirement | R-#### | `^R-\d{4}$` |
| ChangeRequest | CR-#### | `^CR-\d{4}$` |
| Template | UUID v4 | `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` |

### ID-Based Ordering

The ID is the display order among siblings: lower IDs first (G-100 before G-500, F-1049 before F-2500). New IDs land above the highest sibling, so the order is the order in which the tree grew. It is not a priority or an implementation order.

### Date Formats

- `created`, `updated`: `YYYY-MM-DD`, quoted (`"2025-12-29"` or `'2025-12-29'`). Older files may hold full timestamps; leave them, write dates.

### Owner Values

- A responsible human, normally the git email (`git config user.email`), e.g. `"jane.doe@example.com"`.
- Existing role or team values in a tree (e.g. `"Store Manager"`, `"QA"`) are kept as they are, but never invented for new specs.
- Never an agent and never `"system"`.
