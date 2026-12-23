# Re-Importing speckit Specs

## Re-Import (Incremental Conversion)

When existing specs carry speckit provenance (step 1), the skill operates in **re-import mode**. Re-import respects the SPECLAN status lifecycle: editable specs are updated in place; under locked specs new behaviour becomes a draft child, and only changed agreed text gets a change request.

### Step 1: Build Provenance Index

From the `read-many` output of step 1, index the speckit provenance: legacy `decoded.source` starting with `speckit:`, OKF `decoded.sources[].id` starting with `speckit-`. Keep `{source id → path, lifecycle.status, zone}`.

If no speckit provenance is found, this is an additive import (step 1), not a re-import.

### Step 2: Match and Decide

For each incoming speckit element, look up its source id and act on the entity's `zone` (converting.md §5): not found → create; `unlocked` (draft/review/approved) → update the body in place (keep ID, status, owner, created; only here: keep a copy, then OKF `stamp-generated --previous <copy>`, legacy `updated` = today's date if the body text changed); `locked` (in-development/under-test/released) → new behaviour only: a draft child (no CR); changed agreed text: a Change Request owned by the current git user (`--owner "$(git config user.email)"`) with `# Title`, a `## Change` section holding the updated content and `## Acceptance Criteria` with the new and replacing criteria; frontmatter only: a direct frontmatter edit; `frozen` (deprecated) → skip with a warning.

### Step 3: Detect Orphans

After processing all incoming speckit elements, check for SPECLAN entities with speckit provenance that were NOT matched. List orphans for user attention and offer to keep or retire them. Never delete them. Retire only on the user's explicit instruction, following the zone (`speclan-format` → `references/spec-rules.md` → Retire, never delete): an unlocked orphan is deprecated directly (`set-status <file> deprecated --user-instructed`); a locked one gets a deprecation CR (`render-new --write --type changeRequest --parent <ID> --change-type deprecation --title 'Retire <title>' --owner "$(git config user.email)" --by "$BY"`, with an `## Acceptance Criteria` criterion for the behaviour being gone). Implementing that CR means removing the behaviour from the code.

### Step 4: Re-Import Summary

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
