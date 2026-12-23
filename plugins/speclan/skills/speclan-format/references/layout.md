# Layout, IDs, Slugs and Example Files

`render-new` produces everything described here. Use this file to understand an existing tree, to judge a derived slug, or to see a complete file.

## Contents

- [Directories](#directories)
- [IDs](#ids)
- [Slugs](#slugs)
- [A feature in the legacy format](#a-feature-in-the-legacy-format)
- [The same feature in OKF](#the-same-feature-in-okf)
- [Links](#links)

## Directories

| Entity | ID | Storage |
|---|---|---|
| Goal | `G-###` | `goals/G-292-slug.md` (flat) |
| Feature | `F-####` | `features/F-1049-slug/F-1049-slug.md`; sub-features inside the parent's directory |
| Requirement | `R-####` | `<feature>/requirements/R-2046-slug/R-2046-slug.md` |
| Change Request | `CR-####` | `<entity>/change-requests/CR-0731-slug.md` (flat), beside the feature or requirement it changes, never at the tree root |
| Template | UUID v4, in the frontmatter only | `templates/<goals\|features\|requirements>/basic-feature.md` |

- For features and requirements the directory name must match the file name.
- `artifacts/` holds project artifacts, without governance. `.local/` holds working files, outside the write guard.

## IDs

The ID in the file name is authoritative; use it, not the frontmatter, for indexing and collision checks. IDs are generated randomly above the highest sibling and checked for collisions, so siblings read in the order in which the tree grew. That says nothing about importance or implementation order.

## Slugs

The slug is a short form of the title and stops at **20 characters**. Windows refuses paths over 260 characters, features nest, and directory-based entities repeat the slug at the leaf, so every character counts twice.

1. Kebab-case: lowercase `a–z` and digits, words joined by single hyphens. Transliterate instead of dropping (`ä → ae`, `ß → ss`, `é → e`); `/`, `_` and `.` separate words.
2. Usually the leading words of the title that fit, cut at a word boundary. If they are filler (`Support for…`, `Handling of…`), the distinctive words, in the title's order.
3. Only words of the title: no invented abbreviation, acronym or synonym.

The title stays fully descriptive; never shorten it for the file name. A title without a usable slug falls back to the bare ID.

`render-new` derives the slug. Pass `--slug` only when the result reads wrong, on the first render: a title with an apostrophe (`Owner's Dashboard` gives `owner-s-dashboard`; pass `owners-dashboard`), or a single generic word.

| Title | Slug |
|---|---|
| Pet Management | `pet-management` |
| Spec Kit Extension for SPECLAN | `spec-kit-extension` |
| Vaccination Record Export for Pet Owners | `vaccination-record` |
| Restrict Pet Sale to the assigned Store manager | `restrict-pet-sale` |
| Support for Windows Long Paths | `windows-long-paths` |
| Übersicht der Größen | `uebersicht-groessen` |

This governs specs you create or deliberately rename. Many trees predate the limit; leave existing slugs alone unless the user asks for a migration, because a rename touches the directory, the file and every link to it.

## A feature in the legacy format

```markdown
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

# Pet Management

## Overview
What this feature does and why it exists.

## User Story
As a **Store Manager**, I want **comprehensive tools** so that **I can track pets**.

## Scope
- Pet Tracking
- Status Management

## Acceptance Criteria
- [ ] AC1: A store manager can record a new pet and find it again by name
```

The first line after the frontmatter is `# <title>`, equal to `title`; nothing comes before it, and all other sections are H2 or lower. All fields: `legacy-keys.md`.

## The same feature in OKF

```markdown
---
x-speclan-id: F-1049
type: Feature
title: Pet Management
status: draft                    # derived from x-speclan-status, never read
x-speclan-status: draft
x-speclan-owner: manager@store.example
x-speclan-created: '2025-12-29'
x-speclan-updated: '2025-12-29'
x-speclan-goals:
  - G-292
  - G-087
---

# Pet Management
```

The body is the same. All rules: `okf-keys.md`.

## Links

Frontmatter links (OKF spellings in brackets): a feature's `goals` (`x-speclan-goals`) is authoritative, a goal's `contributors` (`x-speclan-contributors`) follows it. A requirement's parent is its directory; the legacy key `feature:` is optional. Child lists on a feature are never started, only continued (`spec-rules.md` → Relations in the frontmatter).

In the body, use relative Markdown links to files that exist. External URLs are fine; links into source code are not.

```markdown
- [Pet Status Lifecycle](../F-1807-pet-status/F-1807-pet-status.md)
```
