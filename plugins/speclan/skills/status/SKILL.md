---
name: status
description: >-
  Shows the SPECLAN setup of the project: tree format, installed helper plugins
  and spec counts by type and status. Use when the user asks for the SPECLAN
  status, statistics or whether SPECLAN is set up.
argument-hint: "[path]"
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read-many *)
---

# SPECLAN Status

Display comprehensive status information about the SPECLAN project.

## Instructions

When invoked, perform these checks and display results in table format:

### 1. Detect SPECLAN Directory

Search for speclan directory starting from provided path or current working directory:
- Check common locations: `speclan/`, `specs/speclan/`, `.speclan/`, `.specs/speclan/` (any of these may be a symlink, e.g. into a spec submodule)
- Verify characteristic subdirectories: `features/` and/or `goals/`, or a root `index.md` (the OKF marker; a new OKF tree may have nothing else yet)
- Simplest: `node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" --state` prints the root and the format state (`speclan`, `okf`, `empty`, `half-migrated`, `update-required`). Show the format state in the results.

If not found, see Error Handling.

### 2. Check Plugin Dependencies

Check if optional plugins/tools are installed:
- **speckit** - Needed for `/speclan:to-speckit` only; `/speclan:from-speckit` reads the files directly
- **BMAD-METHOD** - Check for `_bmad/` directory and `_bmad/bmm/config.yaml`. Needed for `/speclan:from-bmad`, `/speclan:to-bmad` and `/speclan:to-bmad-prd`. Also check if `_bmad-output/planning-artifacts/` contains a PRD.

Display installation status for each.

### 3. Count Specifications by Type

Count spec files in each category:

| Entity | Directory | Pattern |
|--------|-----------|---------|
| Goals | `goals/` | `G-*.md` |
| Features | `features/` | `F-*.md` (recursive) |
| Requirements | `requirements/` or within features | `R-*.md` |
| Templates | `templates/` | `*.md` |

### 4. Analyze Status Distribution

Count specs by lifecycle status with the query script (works for legacy and OKF trees; never grep `status:` lines, OKF's `status` is only draft/stable/deprecated):

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" --type all --full --include-finished <speclan-dir>
```

Also report the tree format: `node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" --state` (`speclan` legacy, `okf`, or a blocked state with its message). Count:
- draft
- review
- approved
- in-development
- under-test
- released
- deprecated

### 5. Check Coverage

Calculate coverage metrics:
- Features with at least one requirement
- Approved features ready for implementation

### 6. Display Results

Present as formatted tables:

```
## SPECLAN Project Status

**Directory:** /path/to/speclan

### Specification Counts
| Entity | Count |
|--------|-------|
| Goals | X |
| Features | X |
| ... | ... |

### Status Distribution
| Status | Count |
|--------|-------|
| approved | X |
| draft | X |
| ... | ... |

### Plugin Dependencies
| Plugin | Status | Required For |
|--------|--------|--------------|
| speckit | Installed/Missing | from-speckit, to-speckit |
| feature-dev | Installed/Missing | implement |
| BMAD-METHOD | Installed/Missing | from-bmad, to-bmad, to-bmad-prd |

### Coverage
| Metric | Value |
|--------|-------|
| Features with requirements | X% |
| Approved features | X |
```

## Error Handling

If SPECLAN directory not found:
```
No SPECLAN directory found in this project.
```

Ask whether the user wants a spec tree. If so, run
`node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" init-tree --root ./speclan` (new trees are OKF; it writes the marker `index.md` and the agent rule files). Never create the tree with mkdir.

If plugin missing and user tries dependent command, show:
```
Error: [plugin] plugin is not installed.

Install with: [installation instructions]
```

### 7. Check Rules Setup

Check if a SPECLAN rules file exists in `.claude/rules/`:

```bash
ls .claude/rules/speclan*.md 2>/dev/null
```

If missing, show:
```
### Rules Setup

No SPECLAN rules file found in .claude/rules/.

For path-restricted format guidance, add a speclan.md rule file to .claude/rules/
with paths: ["speclan/**/*.md"] frontmatter. See https://github.com/user/speclan for the standard template.
```
