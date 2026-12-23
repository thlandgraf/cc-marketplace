---
name: speclan-query
description: This skill should be used when the user asks to "list features", "find requirements", "show approved specs", "get children of a feature", "index specs", "query specs by status", or needs to search, filter, or programmatically query SPECLAN entities by type, status, or parent relationship.
metadata:
  version: "0.1.0"
---

# SPECLAN Query

Fast, flexible querying of SPECLAN entities with JSON output. Query by type, filter by status or parent, with optional full metadata extraction.

## Why Use This Skill

- **Fast**: Filename-based parsing without reading files (unless filters require it)
- **Reliable**: Uses `{PREFIX}-{ID}-{slug}` naming pattern as source of truth
- **Flexible**: Query any entity type, filter by status/parent
- **Structured**: Clean JSON output for programmatic consumption
- **Portable**: Plain Node.js script — no jq, awk, or other external tools required

## Entity Types

| Type | Prefix | Pattern | Location |
|------|--------|---------|----------|
| goal | G- | G-###-*.md | goals/ |
| feature | F- | F-####-*.md | features/ (recursive) |
| requirement | R- | R-####-*.md | features/.../requirements/ |
| change-request | CR- | CR-####-*.md | `<feature or requirement>/change-requests/` (finished CRs hidden by default, see below) |

## Usage

### Script Location

```
${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs
```

### Command Line

```bash
node query.mjs [OPTIONS] [speclan-dir]
```

**Options:**
- `-t, --type TYPE` - Entity type to query (required)
- `-s, --filter-status STATUS` - Filter by status (draft|review|approved|in-development|under-test|released|deprecated)
- `-p, --parent ID` - Filter by parent ID (e.g., F-1234)
- `-f, --full` - Include title and status in output (reads frontmatter)
- `--include-finished` - Also list finished change requests (see below)
- `-h, --help` - Show usage

**Arguments:**
- `speclan-dir` - Path to speclan directory (default: ./speclan)

**Output:**
- JSON array to stdout
- Errors to stderr
- Exit code: 0 = success, 1 = error

**OKF trees.** All modes work in both formats. In an OKF tree, frontmatter reads (`--full`, `--filter-status`, `--parent`) go through the SPECLAN product's own decoder in one batch: `status` is the lifecycle from `x-speclan-status` (never the derived `draft`/`stable`/`deprecated`), and `--parent` follows `x-speclan-parent-id` and the `x-speclan-goals`/`-features`/`-requirements` lists. Legacy trees are read exactly as before. In a half-migrated or update-required tree the script still lists, but warns on stderr that frontmatter values may be wrong for some files; don't present them as authoritative there.

**Finished change requests are hidden by default**, in both formats. A CR is finished when its status is `released` (merged) or `deprecated` (abandoned); the retired legacy `merged`/`closed` count the same. In a legacy tree finished CRs usually sit in `change-requests/_archived/`; in an OKF tree they never move, so only the status tells. For `--type change-request` and `--type all` the script therefore reads each CR's status even in fast mode (the status is printed only with `--full`/`--filter-status`). Pass `--include-finished` to list them too (in a legacy tree this includes the CRs under `_archived/`); `--filter-status released`, `--filter-status deprecated` and `--filter-id` (one named entity) imply it. If the tree's format cannot be determined, a plain listing shows every CR and warns on stderr.

## Examples

### List all features (fast - filename only)

```bash
node query.mjs --type feature speclan
```

Output:
```json
[
  {"id":"F-1049","slug":"pet-management","type":"feature","path":"speclan/features/F-1049-pet-management/F-1049-pet-management.md"},
  {"id":"F-2847","slug":"user-auth","type":"feature","path":"speclan/features/F-2847-user-auth/F-2847-user-auth.md"}
]
```

### List features with full details

```bash
node query.mjs --type feature --full speclan
```

Output:
```json
[
  {"id":"F-1049","slug":"pet-management","type":"feature","path":"...","title":"Pet Management","status":"draft"},
  {"id":"F-2847","slug":"user-auth","type":"feature","path":"...","title":"User Authentication","status":"approved"}
]
```

### Filter by status

```bash
node query.mjs --type feature --filter-status approved speclan
```

### Find requirements for a feature

```bash
node query.mjs --type requirement --parent F-1049 speclan
```

### Find change-requests for a requirement

```bash
node query.mjs --type change-request --parent R-2046 speclan
```

### Combine filters

```bash
node query.mjs --type requirement --parent F-1049 --filter-status approved --full speclan
```

### Query all entity types

```bash
node query.mjs --type all speclan
```

## Query Modes

### Fast Mode (Default)

Only parses filenames, no file content read:
- Extracts ID and slug from filename pattern
- Infers type from ID prefix
- Fastest for simple listing

**Activated when:** No `--full`, `--filter-status`, or `--parent` flags

### Full Mode (Frontmatter Read)

Reads YAML frontmatter when needed:
- Extract title, status from frontmatter
- Required for filtering or full output

**Activated when:** `--full`, `--filter-status`, or `--parent` specified

## JSON Output Schema

### Minimal (fast mode)

```json
{
  "id": "F-1049",
  "slug": "pet-management",
  "type": "feature",
  "path": "speclan/features/F-1049-pet-management/F-1049-pet-management.md"
}
```

### Full (with --full flag)

```json
{
  "id": "F-1049",
  "slug": "pet-management",
  "type": "feature",
  "path": "speclan/...",
  "title": "Pet Management",
  "status": "draft"
}
```

## Parent Filtering

The `--parent` flag checks multiple locations:

1. **Structural parent** - ID appears in file path (e.g., `F-1049-slug/requirements/R-2046-slug/`)
2. **Frontmatter fields** - `feature:`, `requirement:`, `parentId:`
3. **Array fields** - Goals array (`- G-123`)

## Integration Examples

### In sync-from-session Command

```bash
# Index existing features
FEATURES_JSON=$(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" --type feature --full speclan)

# Check if feature exists
if echo "$FEATURES_JSON" | grep -q '"id":"F-1049"'; then
  echo "Feature exists"
fi

# Get editable features (not locked)
EDITABLE=$(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" --type feature --filter-status draft speclan)
```

### Extract specific fields with grep

```bash
# Get all feature IDs
node query.mjs --type feature speclan | grep -oE '"id":"[^"]+"' | cut -d'"' -f4

# Get all paths
node query.mjs --type feature speclan | grep -oE '"path":"[^"]+"' | cut -d'"' -f4

# Count entities
node query.mjs --type requirement speclan | grep -c '"id"'
```

### Process each entity

```bash
node query.mjs --type feature --full speclan | grep -oE '"id":"[^"]+"' | cut -d'"' -f4 | while read -r fid; do
  echo "Processing feature: $fid"
  req_count=$(node query.mjs --type requirement --parent "$fid" speclan | grep -c '"id"' || echo 0)
  echo "  Requirements: $req_count"
done
```

## Status Reference

For the full status lifecycle and editability rules, consult the
`speclan-format` skill. Key point: statuses `draft`, `review`, `approved`
are editable; `in-development`, `under-test`, `released` require Change Requests;
`deprecated` is frozen; reactivation to `draft` happens only on the user's explicit instruction.

## Error Handling

| Scenario | Behavior |
|----------|----------|
| Missing speclan dir | Error message, exit 1 |
| Invalid entity type | Error message, exit 1 |
| No matches found | Empty JSON array `[]`, exit 0 |
| Malformed filename | Skipped silently |
| Template files | Skipped automatically |
| Archived files | Skipped automatically (archived CRs: listed with `--include-finished`) |
| Finished CRs (`released`/`deprecated`) | Hidden unless `--include-finished`, `--filter-status released\|deprecated` or `--filter-id` |

## Performance Notes

- **Fast mode**: ~50ms for 100 features (filename parsing only)
- **Full mode**: ~500ms for 100 features (frontmatter reads)
- No caching between queries
- No depth limits on recursive search
- Files in `/templates/` and `/_archived/` are excluded (`/_archived/` CRs are included with `--include-finished`)
