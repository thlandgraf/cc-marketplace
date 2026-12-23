# SPECLAN Validation Rules

When creating or updating SPECLAN entities, enforce these validation rules to ensure structure compliance.

The frontmatter helper is `<plugin root>/scripts/spec-frontmatter.mjs`; `<plugin root>` is the directory two levels above the `speclan-format` skill directory.

## Contents

- [Required YAML Frontmatter Fields](#required-yaml-frontmatter-fields)
- [ID Format Validation](#id-format-validation)
- [Directory and File Naming Enforcement](#directory-and-file-naming-enforcement)
- [Parent-Child Relationship Validation](#parent-child-relationship-validation)
- [Status Lifecycle Rules](#status-lifecycle-rules)
- [Entity-Specific Field Validation](#entity-specific-field-validation)
- [Validation Checklist](#validation-checklist)

## Required YAML Frontmatter Fields

All entities MUST have these fields present and non-empty:

| Field | Validation |
|-------|------------|
| `id` | Must match entity-specific ID format (see below) |
| `type` | Must be one of: `goal`, `feature`, `requirement`, `template`, `change-request` (older files: `changeRequest`) |
| `title` | Non-empty string |
| `status` | Must be valid status value for entity type (templates have none) |
| `owner` | A responsible human, normally the git email; existing values are kept, never invented |
| `created` | `YYYY-MM-DD` date |
| `updated` | `YYYY-MM-DD` date of the last content change, must be >= `created` |

The body starts with `# Title`; Features, Requirements and CRs need `## Acceptance Criteria` with at least one checkbox criterion (`spec-rules.md` → Body).

## ID Format Validation

Each entity type has a strict ID format:

| Entity | Regex Pattern | Valid Examples | Invalid Examples |
|--------|---------------|----------------|------------------|
| Goal | `^G-\d{3}$` | G-142, G-999 | G-42, G-1234, G-ABC |
| Feature | `^F-\d{4}$` | F-1049, F-9999 | F-049, F-12345, f-1234 |
| Requirement | `^R-\d{4}$` | R-2046, R-1000 | R-046, R-99999 |
| ChangeRequest | `^CR-\d{4}$` | CR-0731, CR-9999 | CR-01, CR-12345 |
| Template | UUID v4 | `bf5cb38b-7417-...` | Any non-UUID |

**Validation regex (JavaScript):**
```javascript
const ID_PATTERNS = {
  goal: /^G-\d{3}$/,
  feature: /^F-\d{4}$/,
  requirement: /^R-\d{4}$/,
  changeRequest: /^CR-\d{4}$/,
  template: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
};
```

## Directory and File Naming Enforcement

**Directory-based entities** (Feature, Requirement):

1. Directory name MUST match the markdown filename inside
2. Format: `<ID>-<kebab-case-title>/`
3. Contained file: `<ID>-<kebab-case-title>.md`

**Validation rules:**
```
# Valid
F-1049-pet-management/F-1049-pet-management.md    ✓
R-2046-health-check/R-2046-health-check.md        ✓

# Invalid
F-1049-pet-management/F-1049.md                   ✗ (filename mismatch)
F-1049/F-1049-pet-management.md                   ✗ (directory name incomplete)
f-1049-pet-management/F-1049-pet-management.md    ✗ (case mismatch)
```

**Flat-file entities** (Goal, ChangeRequest):

1. File format: `<ID>-<kebab-case-title>.md`
2. Placed directly in parent directory (no subdirectory)

### Slug Length

The kebab-case slug is capped at **20 characters** for every entity type, so
deeply nested trees stay under the 260-character path limit Windows enforces.
Directory-based entities pay for their slug twice (`F-####-slug/F-####-slug.md`),
which is what makes long slugs expensive.

Derivation: `layout.md` → Slugs. In short: a short form of the title in
kebab-case (transliterated, `ä → ae`), usually its leading words cut at a word
boundary, the distinctive words when the title opens with filler; only words of
the title, never an abbreviation. `title:` itself is never cut or reworded.

```
# Valid                                    slug length
F-1049-pet-management/                     14  ✓
R-0017-vaccination-record/                 18  ✓  title: Vaccination Record Export for Pet Owners
CR-0023-restrict-pet-sale.md               17  ✓
G-292-internationalization.md              20  ✓  exactly at the cap

# Invalid
R-0017-vaccination-record-export/           25  ✗ over the cap
R-0017-vaccination-record-e/               20  ✗ fits, but chopped "export" mid-way — cut at a hyphen
R-0017-vacrec-export/                      13  ✗ invented abbreviation — use words of the title
R-0017-vaccination-record-/                19  ✗ trailing hyphen left by the cut
```

Applies to entities being **created or renamed**. Trees built before the cap
commonly hold longer slugs; renaming one requires renaming its directory, its
file, and every reference pointing at it, so leave them unless a migration is
explicitly requested.

## Parent-Child Relationship Validation

Entities must correctly reference their parents:

| Entity | Required Parent Field | Parent Type | Validation |
|--------|----------------------|-------------|------------|
| Feature | `goals` (array, optional) | Goal | Each ID must exist as `G-###` in `speclan/goals/` |
| Requirement | `feature` (legacy, optional) | Feature | The directory is the parent and wins |
| ChangeRequest | `parentId` + `parentType` | Feature/Requirement | Parent must exist and parentType must match |

**Directory placement validation:**
- Requirements MUST be in `features/<parent-feature>/requirements/`
- Child features MUST be in `features/<parent-feature>/`
- ChangeRequests MUST be in `<parent-entity>/change-requests/`

## Status Lifecycle Rules

### Valid Status Values

**Feature, Requirement:**
```
draft | review | approved | in-development | under-test | released | deprecated
```

**Goal** (short lifecycle, never locked, no CRs):
```
draft | review | approved | deprecated
```

**ChangeRequest entities:** same lifecycle as standard entities.
```
draft | review | approved | in-development | under-test | released | deprecated
```
> Legacy CR statuses `pending`/`merged`/`closed` are retired
> (`pending` → `draft`, `merged` → `released`, `closed` → `deprecated`).

### Editability Rules

| Status | Direct Edit Allowed | Change Request Required |
|--------|--------------------|-----------------------|
| `draft` | Yes | No |
| `review` | Yes | No |
| `approved` | Yes | No |
| `in-development` | Frontmatter, markers, repairs, new draft children | **Only for body or criterion text** |
| `under-test` | Frontmatter, markers, repairs, new draft children | **Only for body or criterion text** |
| `released` | Frontmatter, markers, repairs, new draft children | **Only for body or criterion text** |
| `deprecated` | **No** (frozen) | **Never** |

**CRITICAL:** Before modifying any entity, check its status:

```bash
# Editability, in both tree formats (never grep `status:`: OKF's is draft/stable/deprecated)
zone=$(node "<plugin root>/scripts/spec-frontmatter.mjs" read "$file" </dev/null \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);if(!j.ok){console.error(`read failed: ${j.error}: ${j.message}`);process.exit(1)}console.log(j.data.zone)})') \
  || { echo "Cannot read the spec; treat it as read-only and tell the user."; exit 1; }
case "$zone" in
  locked)                          echo "Locked: body or criterion text changes need a Change Request; frontmatter, markers and draft children are direct." ;;
  frozen|finished-cr)              echo "Read-only: no edits ($zone)." ;;
  unreadable)                      echo "Status unreadable: only a frontmatter repair that restores a valid status; otherwise report." ;;
  unlocked|template)               echo "Entity is editable." ;;
  *)                               echo "Cannot determine editability ($zone); treat as read-only and tell the user." ;;
esac
```

### Change Requests and Status Moves

The rules follow `references/okf-keys.md` → Status, Edit modes and Change Requests; the legacy write check applies the same zones.

- **CRs only for text:** a Change Request (`CR-####`) is needed only to change the body or criterion text of a locked Feature or Requirement (`in-development`, `under-test`, `released`), or to retire it (`--change-type deprecation`, see `spec-rules.md` → Retire, never delete).
- **No CRs** for unlocked specs, frontmatter, checkbox markers, content-neutral repairs (a word-for-word spelling fix included) or pure extensions (new `draft` children). Exception: `type`, `title`, `created`, `parentId`, `parentType`, `changeType` on a locked spec change only through a CR.
- **Deprecated is frozen:** no edits, no CRs.
- **Moves** (always with `spec-frontmatter.mjs set-status`, never by hand): forward one step; backward freely within the unlocked zone and within the locked zone (e.g. `released → in-development`); never locked → unlocked; unlocked → `deprecated` directly (`set-status --user-instructed`); locked → `deprecated` only by merging a deprecation CR; reactivation `deprecated → draft` only on the user's explicit instruction.
- **Finishing CRs:** with `finalise-cr`, or by the user in the SPECLAN extension; only on the user's explicit instruction, never by setting the CR's status. See `helper-commands.md` → Finishing a Change Request, and `okf-keys.md`.

## Entity-Specific Field Validation

These are the **legacy** keys. OKF trees use the keys in `references/okf-keys.md`.

### Goal (`G-###`)

| Field | Required | Validation |
|-------|----------|------------|
| `contributors` | No | Array of valid `F-####` IDs |

### Feature (`F-####`)

| Field | Required | Validation |
|-------|----------|------------|
| `goals` | No | Array of valid `G-###` IDs (an empty list is fine) |

Child lists (`requirements`, `features`): never start one; where the feature already has one, append the new child's ID (no `updated` change). The filesystem says what a feature contains, and a child list never beats it. Never write `bundlePath`.

### Requirement (`R-####`)

| Field | Required | Validation |
|-------|----------|------------|
| `feature` | Legacy only | Valid `F-####` ID; the parent is the directory, which wins |

### ChangeRequest (`CR-####`)

| Field | Required | Validation |
|-------|----------|------------|
| `parentId` | Yes | Valid entity ID (F-####, R-####, etc.) |
| `parentType` | Yes | `feature`, `requirement` |
| `changeType` | Yes | `enhancement`, `bugfix`, `breaking`, `deprecation`, `documentation`, `artifact` (informal) |

CRs carry no `description`. `changes` is historical and optional; never write it.

## Validation Checklist

Before creating/updating any SPECLAN entity, verify:

- [ ] ID format matches entity type regex
- [ ] All required fields present and non-empty
- [ ] `type` field matches expected entity type
- [ ] `status` is valid for entity type
- [ ] Parent references (if any) point to existing entities
- [ ] File/directory naming matches convention
- [ ] Slug is at most 20 characters, words of the title cut at a word boundary, no trailing hyphen
- [ ] File placed in correct directory location
- [ ] Locked text change → Change Request
- [ ] `updated` changes only on a content (body or criterion text) change; in OKF only through `stamp-generated`
- [ ] Body starts with `# Title`; Features, Requirements and CRs have `## Acceptance Criteria` with at least one criterion
- [ ] Goal links maintained from the feature side (`Feature.goals` authoritative, goal `contributors` brought in line)
