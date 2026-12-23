# Re-Importing BMAD Artifacts

## Re-Import (Incremental Conversion)

When existing specs carry BMAD provenance (step 1), the skill operates in **re-import mode**. Re-import respects the SPECLAN status lifecycle: editable specs are updated in place; under locked specs new behaviour becomes a draft child, and only changed agreed text gets a change request.

### Step 1: Build Provenance Index

From the `read-many` output of step 1, index the BMAD provenance: legacy `decoded.source` starting with `bmad:`, OKF `decoded.sources[].id` starting with `bmad-`. Keep `{source id → path, lifecycle.status, zone}`, for example:
```
bmad:FR23 → speclan/features/F-1234-rendering/requirements/R-5678-grid-display/R-5678-grid-display.md, in-development, locked
bmad-epic-3 → speclan/features/F-1234-rendering/F-1234-rendering.md, review, unlocked
```

If no BMAD provenance is found, this is an additive import (step 1), not a re-import.

### Step 2: Match and Decide

For each incoming BMAD element, look up its source id and act on the entity's `zone` (converting.md §5):

| zone | Action |
|---|---|
| **not found** | Create a new entity (normal first-run flow, with `--source`) |
| `unlocked` (draft/review/approved) | **Update in place**: keep a copy, overwrite the body; keep ID, status, owner, created. Only here: OKF `stamp-generated --previous <copy>`; legacy: set `updated` to today's date (`YYYY-MM-DD`) if the body text changed. |
| `locked`, new behaviour only | **Draft child**: `render-new --parent <ID>` (sub-feature or requirement); no CR. |
| `locked`, only frontmatter changed | **Frontmatter-only edit**; no CR. |
| `locked` (in-development/under-test/released), agreed text changed | **Change Request**: `render-new --type changeRequest --parent <ID> --change-type enhancement --owner "$(git config user.email)" --title 'Re-import update: <brief description>'` (the CR's owner is whoever files it, not the PRD's author). Body: `# Title`, `## Change` (what changed and the updated content from BMAD; name the BMAD identifier), `## Acceptance Criteria` (the new and replacing criteria). No `--description`, no `--source` on CRs. |
| `frozen` (deprecated) | **Skip**: log a warning, do not touch the entity. |

### Step 3: Detect Orphans

After processing all incoming BMAD elements, check for SPECLAN entities with BMAD provenance that were NOT matched by any incoming element. These are **orphans** — entities that existed in the previous BMAD version but are no longer present.

List orphans for user attention:
```
### Orphaned Entities (removed from BMAD source)
| Entity | Source | Status | Path |
|--------|--------|--------|------|
| R-5678 | bmad:FR42 | review | speclan/features/.../R-5678-slug.md |

These entities have source references to BMAD elements that no longer exist.
Options: keep as-is, or retire (deprecate).
```

Never delete orphans, and propose retiring only; act on the user's explicit instruction. Retiring follows the zone (`speclan-format` → `references/spec-rules.md` → Retire, never delete): an unlocked orphan is deprecated directly (`set-status <file> deprecated --user-instructed`); a locked one gets a deprecation CR (`render-new --type changeRequest --parent <ID> --change-type deprecation --title 'Retire <title>' --owner "$(git config user.email)" --by "$BY"`, body saying what is retired and why, with an `## Acceptance Criteria` criterion for the behaviour being gone). Implementing that CR means removing the behaviour from the code.

### Step 4: Re-Import Summary

Include re-import statistics in the output summary:

```
### Re-Import Stats
| Action | Count |
|--------|-------|
| Created (new) | X |
| Updated (editable) | Y |
| Draft children (locked parent) | D |
| Change Requests (locked, text changed) | Z |
| Skipped (deprecated) | W |
| Orphaned (removed from source) | V |
```
