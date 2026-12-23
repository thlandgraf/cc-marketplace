---
name: ask
description: >-
  Answers questions about SPECLAN specifications with their full context:
  hierarchy, goals, status, change requests, links. Use whenever someone asks
  about a feature, requirement, goal or change request, names an entity ID
  (G-###, F-####, R-####, CR-####), asks what is approved or ready to implement,
  or wants an overview of the specs, even if they don't say "SPECLAN" or "spec".
argument-hint: "<entity ID or question>"
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read-many *)
metadata:
  version: "0.3.0"
---

# SPECLAN Ask

Answer questions about SPECLAN specifications holistically. A spec rarely lives on its own — its ancestors, siblings, contributing goal, child entities, change requests, and implementation status all matter. The goal is to give the user a comprehensive, contextual answer — not just dump a single file.

## Scope

Answer from the spec tree only: spec files, the SPECLAN rules and the status lifecycle. Keep every project search inside `$SPECLAN_ROOT`; don't search application code or configuration. "Where do we set the status" or "how does X work" is a question about the specs. The plugin's own files (this skill, `speclan-format/references/`) may always be read; their rules win over the tree's own `speclan/CLAUDE.md` / `AGENTS.md`, which may be older.

## Core Principle: Context Over Content

Do not just read and parrot a single file. Instead, build a **contextual picture**:

1. **The entity itself** — frontmatter + body summary
2. **Upward** — every ancestor feature (what they state applies here too), the goals on that path, and the product-wide feature if there is one
3. **Downward** — child requirements, nested features
4. **Sideways** — sibling requirements/features at the same level
5. **Change history** — active change requests on this entity
6. **Status context** — what the status means for editability and next steps

## Workflow

### 1. Locate the Speclan Root

Use the detection script to find the speclan directory:

```bash
SPECLAN_ROOT=$(node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs")
```

If no speclan root is found, inform the user that no SPECLAN project was detected.

### 2. Identify What the User Is Asking About

Parse the user's question to determine:

- **By ID** — `F-0471`, `R-0311`, `G-001`, `CR-0012` → locate directly via query script
- **By name/slug** — "alien grid movement", "core gameplay" → search filenames and titles
- **By type** — "all features", "approved requirements" → use query with filters
- **By relationship** — "children of F-0471", "what contributes to G-001" → use parent filtering
- **By status** — "what's in development", "approved specs" → use status filtering

### 3. Gather the Entity

Use the query script for discovery:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" \
  --type all --full "$SPECLAN_ROOT"
```

For targeted lookups, filter by type and optionally parent:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" \
  --type feature --filter-status approved "$SPECLAN_ROOT"
```

Then read the entity's markdown file for the body. Take frontmatter only from `query.mjs --full` or the helper, never from grep or the raw lines (legacy and OKF spell the keys differently, and OKF's plain `status:` is only a derived value):

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read <spec file> </dev/null
find "$SPECLAN_ROOT/features/F-0471-slug" -name '*.md' | node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read-many -
```

`read` returns `data.decoded` (legacy key names in both formats), `data.lifecycle.status`, `data.zone` (`unlocked`, `locked`, `frozen`, `finished-cr`) and `data.kind`. `read-many` prints one flat JSON line per file with the same fields (no `data` wrapper) and a final `{"ok":true,"done":N}` line.

### 4. Build Contextual Picture

For every entity found, gather its context using the **relationship exploration** procedure in `references/context-gathering.md`. This is the core of the skill — it turns a flat file read into a rich, interconnected answer.

### 5. Compose the Answer

Structure the response based on what the user asked:

#### Single Entity Question ("tell me about F-0471")

Present in this order:

1. **Identity** — ID, title, type, status, owner
2. **Status meaning**: editable/locked/frozen, what transitions are possible (see "Edit Rules" below)
3. **Goal alignment** — which goal(s) this contributes to, with goal titles
4. **Parent context** — if requirement: the parent feature; if nested feature: the parent feature
5. **Body summary** — concise summary of the spec content (description, acceptance criteria, key points)
6. **Children** — list child requirements or sub-features with their statuses
7. **Siblings** — other entities at the same level (fellow requirements under same feature, fellow features under same goal)
8. **Change requests** — any active CRs on this entity or its children
9. **Cross-references** — any `tags` that connect to other entities, any mentions in other specs

#### Status/Filter Question ("what's approved", "show in-development features")

Present as a structured table:

| ID | Title | Type | Parent | Owner |
|----|-------|------|--------|-------|

Group by goal or parent feature for readability.

#### Relationship Question ("children of F-0471", "what contributes to G-001")

Present the relationship tree, showing status badges:

```
G-001 Core Game Experience [released]
  F-0471 Core Gameplay [in-development]
    R-0311 Lateral March Edge Reversal [approved]
    R-0312 Descent After Reversal [in-development]
    ...
```

### 6. Point Out Open Questions

If a spec you used, or an ancestor that bears on the question, contains `[OPEN:` or `## Open Questions`, or leaves open what the user asked, say so in the answer. For each question look through the related specs and give the best solution marked **recommended**, with the reason and the specs it rests on, plus real alternatives. Never present it as what the specs say. Ask the user to settle it, and say which part of your answer depends on it. For a list or status question, only name the specs that have open questions, without recommendations. Rules: `${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md` → Using a spec with open questions.

### 7. Add Actionable Context

Based on status and relationships, suggest relevant next steps:

- **draft** entities → "Ready for review when content is complete"
- **approved** entities → "Ready for implementation. Use `/speclan:plan-manual` to create an implementation plan"
- **in-development** with every acceptance criterion of its own at `[~]` → "Its criteria are proven; consider moving it to `under-test`". Judge each spec by its own criteria only: parent and child statuses are independent, so never derive or propose a status from the children's statuses
- **Entity with active CRs** → "Has N pending change request(s) — review before proceeding"
- **Orphan entities** (no goal link) → "Not linked to any goal — consider adding goal alignment"

## Edit Rules

Before you say what may change on a spec (locked or not, CRs, children, status moves, merging), Read `${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md` ("Status and edit modes", "Change Requests", "Retire, never delete"). In an OKF tree also Read `${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/okf-keys.md` → "Edit modes" and "Change Requests"; it wins where the two differ.

**Precedence.** These plugin rules win over the tree's own `speclan/CLAUDE.md` / `AGENTS.md`, which may be older. Don't take edit rules from those files, and don't cite them as the source.

Ready-made summary for a **locked** spec (in-development, under-test, released); check it against spec-rules.md before you use it:

- **Body and criterion text** (wording, adding or removing a criterion) change only through a Change Request on the spec: `render-new --type changeRequest --parent <ID>`.
- **New behaviour** goes into a new `draft` child requirement or sub-feature, no CR. The parent's text and `updated` stay as they are.
- **Direct, no CR:** frontmatter such as `owner`, `tags`, `description`, goal and child lists; checkbox markers (an agent sets `[~]` or `[f]` only on evidence; `[x]` and `[!]` only a human); content-neutral repairs: link fixes and re-pointing, word-for-word spelling fixes, formatting.
- **Not by hand:** `id`, `type`, `title`, `created`, and a CR's `parentId`, `parentType`, `changeType` (the write guard refuses them). Statuses change only through `spec-frontmatter.mjs set-status`, one step at a time; `released`, `deprecated` and reactivation only on the user's explicit instruction. A locked spec is retired through a deprecation CR.
- **`updated`** changes only when body or criterion text changes.
- **Merging a CR** happens only on the user's instruction. With `finalise-cr`, in both formats, and only once the CR itself is locked (in-development or later); an `approved` CR on a locked spec is refused. See `speclan-format` → `references/helper-commands.md` → Finishing a Change Request.

Unlocked specs (draft, review, approved) are edited directly and never get CRs. Deprecated specs are frozen. Goals never lock and never get CRs.

Statuses are independent: never propose moving a parent, child or goal because of this spec's status.

## Status Badge Reference

Use these inline badges for compact status display:

| Status | Badge |
|--------|-------|
| draft | `[draft]` |
| review | `[review]` |
| approved | `[approved]` |
| in-development | `[in-dev]` |
| under-test | `[testing]` |
| released | `[released]` |
| deprecated | `[deprecated]` |

## Important Boundaries

This skill is **read-only**: it answers questions but doesn't modify specs. If the user accepts a recommended answer to an open question, that is a request to write it into the spec: follow the `speclan-format` skill and `${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md → When a question is answered` (locked spec: Change Request). If the user wants to change something, point them to the appropriate command or skill (e.g., `implement-manual` for implementation, or direct editing for unlocked specs). This separation matters because answering questions and making changes are different intents, and accidental modifications while exploring can be disruptive.

Extract entity IDs from filenames/dirnames rather than frontmatter — the filename pattern `{PREFIX}-{ID}-{slug}` is the authoritative source of truth across all SPECLAN tools.

The hierarchy flows Goal → Feature → Requirement, with features nesting under other features. Requirements are always leaf nodes. When locked entities (in-development, under-test, released) come up, give the locked-spec summary from "Edit Rules": changing their agreed text requires a Change Request, while new behaviour can be added as a `draft` child without one. This is often the most actionable piece of context for the user.

## Additional Resources

### Reference Files

- **`references/context-gathering.md`** — detailed procedure for building the contextual picture around any entity, including upward/downward/sideways/CR exploration steps

### Leveraged Skills

This skill builds on knowledge from:
- **`speclan-format`** (`${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/SKILL.md`) — entity hierarchy, status lifecycle, field definitions, validation rules. The edit rules are in its `references/spec-rules.md` (and `okf-keys.md` for OKF trees)
- **`speclan-query`** (`${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/SKILL.md`) — fast entity discovery and filtering via `scripts/query.mjs`
