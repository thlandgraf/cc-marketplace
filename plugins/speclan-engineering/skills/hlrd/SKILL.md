---
name: hlrd
description: >-
  Imports a requirements document (HLRD, PRD, product brief) into SPECLAN:
  vision, mission, goals, features, requirements and their links, asking the
  user about ambiguities. Use when the user asks to "import this PRD", "turn
  this requirements doc into specs", "bootstrap specs from my document" or wants
  to turn prose requirements into structured specs.
argument-hint: "[file path or inline requirements text]"
allowed-tools:
  - Read
  - Glob
  - Grep
metadata:
  version: "0.1.0"
---

# HLRD Authoring Pipeline

Transform an unstructured High-Level Requirements Document (HLRD) into a structured SPECLAN specification hierarchy through an interactive, multi-phase pipeline.

This skill follows the HLRD wizard of the SPECLAN VS Code extension, with native file operations instead of MCP tool calls (Read/Write/Edit/Glob/Grep) and `AskUserQuestion` prompts instead of the wizard's choice screens.

## Pipeline at a glance

```
Preflight       → Input resolution, speclan detection, entry point, complexity
Phase 0         → Vision & Mission  (speclan/vision.md, speclan/mission.md)
Phase 1         → Planning          (Goals + Features plan, with clarifications)
Phase 2         → Entity Creation   (Goals → Features, create & modify)
Phase 2.5       → Requirements      (per feature, testable + traceable)
Phase 3         → Cross-Referencing (inline markdown links + goal contributions)
Summary         → Report what was created / modified / failed
```

Each phase is described in full below. Details that would otherwise bloat this file live in the `references/` directory — consult them when running the corresponding phase.

## Prerequisites

Before running any phase, verify the environment:

1. **speclan plugin must be loaded, with its helper scripts.** Look for the `speclan-format` and `speclan-query` skills in the available skills list, then locate `<speclan plugin>` per "Working with the spec tree", section 1, in `references/entity-content.md`. If the plugin or its `scripts/spec-frontmatter.mjs` is missing, stop and tell the user to install or update the `speclan` plugin (this skill reuses its helpers rather than duplicating their logic).

2. **`speclan/` tree.** Run `detect-speclan.mjs --state [<project dir>]` (section 2 of the same file). Legacy (`speclan`) and `okf` trees both work; on `half-migrated` or `update-required`, stop and quote the message. If no tree is found, ask the user via AskUserQuestion:
   - `Create a spec tree now` — run `init-tree --root <project>/speclan` (new trees are OKF); never create it with `mkdir`
   - `Use a different path` — ask for the path in a follow-up
   - `Cancel` — stop the pipeline

3. **Locked specs are not a reason to stop.** An existing tree full of `in-development`, `under-test` or `released` specs is a normal target: locked features take new `draft` sub-features and requirements directly, and only a change to a locked spec's agreed text needs a Change Request. `deprecated` specs are frozen and are left alone. The zone table is in `references/entity-content.md` section 6.

## Preflight

### Step 1 — Resolve HLRD content

The input is `$ARGUMENTS`. Auto-detect its form:

- **Path**: if the argument ends in `.md`, `.txt`, `.markdown`, or is an existing file path under the project, Read it. Treat the file as read-only (never modify the HLRD source).
- **Inline text**: if the argument is non-empty text that isn't a path (contains spaces or newlines, or no existing file matches), treat it as inline HLRD content.
- **Empty**: use AskUserQuestion to ask the user how they want to provide the HLRD. Offer: `Provide a file path`, `Paste inline content`. On "file path", ask for the path in a follow-up. On "paste inline", tell the user to reply with the full HLRD text in their next message, then continue the pipeline once they do.
- **Path given but missing**: AskUserQuestion reporting the missing file and asking for a corrected path.

Compute the word count of the resolved content — you need it for Step 4.

### Step 2 — Confirm the speclan directory

Having detected the `speclan/` location in the prerequisites, remember its absolute path. Every subsequent file operation uses paths relative to this root.

### Step 2.5 — Resolve the owner value

The owner is set only on specs this pipeline **creates** (`render-new --owner`); specs it modifies keep theirs. Resolve two values once, per "The owner" (section 4 of `references/entity-content.md`), and cache them:

- `owner_value` — for every Goal, Feature and Requirement derived from the HLRD: the git author of the HLRD file, `git log --diff-filter=A --format=%ae -- <hlrd file> | tail -1`. If that is empty (untracked file, no history, or inline HLRD text), the current user, `git config user.email`.
- `filer_value` — for any Change Request this run files: the current user, `git config user.email`. A CR's owner is whoever files it, never the document's author.

If `git config user.email` is empty where it is needed, ask via `AskUserQuestion`; never use a placeholder.

Report the resolved owner(s) to the user in the initial status message: *"Running HLRD import; specs will be owned by `<owner_value>` (author of the HLRD)"*, so they know what will be stamped on every produced spec.

### Step 3 — Entry point

Use AskUserQuestion to ask where the import should land:

- `Import at project root` — new top-level goals/features
- `Nest under an existing feature` — imports a subtree; requires picking a parent feature

If the user picks "Nest under an existing feature", list candidate features with `node "<speclan plugin>/skills/speclan-query/scripts/query.mjs" --type feature --full <speclan root>` (lifecycle status in both formats). Offer unlocked **and locked** features: a locked feature takes the import as new `draft` sub-features and requirements without a Change Request. Leave out `deprecated` features (frozen; nothing goes under them). Never read the status from the raw `status:` key: in OKF trees it is only `draft`/`stable`/`deprecated`.

`AskUserQuestion` supports up to 4 options per question. If there are more than 4 candidates, present them in pages of 4 with an explicit "Show more candidates" option on each page until the user picks one or explicitly cancels.

Record the decision as:
- `{ mode: 'root' }` — top-level import
- `{ mode: 'subtree', parentFeatureId: 'F-####', parentFeatureTitle: '...' }` — subtree import

### Step 4 — Complexity recommendation

Compute the recommended complexity level from the word count using `references/complexity-levels.md` (word-count → level index → feature range). Then use AskUserQuestion to confirm, presenting all five options with the recommendation marked. Read `references/complexity-levels.md` now if you haven't yet — it has the exact thresholds, feature ranges, and the guidance text to inject into the planning prompt.

Store the chosen level index; subsequent phases use it to shape the plan.

## Phase 0 — Vision & Mission

**Goal:** Create or update `speclan/vision.md` and `speclan/mission.md` based on the HLRD, so the project has a strategic foundation before feature planning begins.

This phase always runs — even for subtree imports — because the AI is instructed to leave a file "unchanged" when the existing content is already comprehensive, so the cost of running it when it's unnecessary is minimal. Refusing to run it, by contrast, would silently skip a chance to align the project's north star with the newly imported scope.

**Read `references/vision-mission.md` now.** It contains the full extraction procedure, the aspirational-vs-operational tone rules, word counts, anti-implementation guardrails, and the create/update/unchanged decision logic.

After the phase completes, report to the user: `Vision {created|updated|unchanged}, Mission {created|updated|unchanged}`.

## Phase 1 — Planning

**Goal:** Produce a lightweight plan of Goals and Features to create or modify — NOT full entity content, and NOT requirements (those come in Phase 2.5).

### Step 1 — Explore existing specs

Before producing a plan, explore what already exists so the plan can reference existing entities instead of duplicating them:

1. List the goals: `query.mjs --type goal --full <speclan root>` (`id`, `title`, lifecycle `status`, `path`).
2. List the features the same way (`--type feature --full`) and build a lightweight in-memory feature tree (id, title, parent inferred from directory nesting, status, zone: unlocked `draft|review|approved`, locked `in-development|under-test|released`, frozen `deprecated`).
3. `Grep` the HLRD's key domain nouns across `speclan/` to find semantically related entities.

### Step 2 — Draft the plan

Produce an internal plan listing each proposed entity with these fields:

- `type`: `goal` or `feature`
- `action`: `create` or `modify` or `changeRequest` or `reference` (`reference` means the HLRD item maps to an existing entity — record it but take no action this phase)
- `title`: 3–6 words for goals, capability name for features
- `summary`: 1–2 sentences describing what this entity covers
- `existingId`: required for `modify` and `reference`
- `parentHint`: for features — the parent feature title/ID or `null` for root (subtree imports default the parent to the selected entry-point feature). A locked feature is a valid parent; a deprecated one is not.

**Budget the feature count** according to the complexity level chosen in preflight. The range is a target, not a limit: if the plan sits well above it, look for related features to collapse; well below, for compound features to split.

**Route existing entities by zone.** When an HLRD item maps to an existing entity, the action follows the zone table in `references/entity-content.md` section 6: an unlocked entity → `modify`; a locked entity whose agreed text stays → `create` new `draft` children under it for the new behaviour (or `reference` if nothing is new); a locked entity whose agreed text the HLRD contradicts or changes → `changeRequest`; a deprecated entity → `reference` only, listed as skipped (frozen) in the summary.

**Respect the entry-point.** For a subtree import, every new top-level feature becomes a child of the entry-point feature. For a root import, features can be root-level or children.

### Step 3 — Clarification loop

Include open questions of the existing specs the plan builds on, with recommended answers (`references/entity-content.md` → Before you create or change content).

The reference agent uses multi-choice JSON to surface ambiguities. In Claude Code, translate each would-be clarification into an `AskUserQuestion` call — see `references/clarification-patterns.md` for the translation rules and anti-patterns (read it before the first clarification).

Hard limits:

- **At most 2 rounds** of clarification per planning pass. If after round 2 ambiguities remain, make a reasonable judgment call and proceed — the new specs are `draft`, so the user can refine them directly later.
- **At most 5 clarifications per round**, delivered as 5 separate `AskUserQuestion` calls (the tool supports ≤4 questions per invocation, so batching is not worth the complexity — one question per call is clearer).
- **Hard cap of 8 total clarifications** across both rounds. Prefer to ask fewer, higher-value questions.

Only ask when the ambiguity would genuinely change the entity structure — scope ambiguity, multiple valid interpretations, unclear parent/child relationships, missing priorities. **Never** ask about internal implementation details, styling, or edge cases that can be reasonably inferred. A platform, technology or architectural boundary the HLRD prescribes is not an implementation detail to drop: it becomes a constraint requirement (Rule 0 in `references/entity-content.md`). A typical HLRD produces 2–5 clarification questions total; finding zero ambiguities is unusual — re-read the document before concluding none exist.

Fold each answer directly into the plan before proceeding.

### Step 4 — Report the plan

Before entering Phase 2, show the user a brief summary: `I'm about to create X goals and Y features (Z marked for modification, C change requests, S deprecated specs skipped). Starting now.` Do NOT wait for approval — the user explicitly chose create-and-go rather than an approval gate. If you need to pause, stream progress clearly so they can interrupt.

## Phase 2 — Entity Creation

**Goal:** Create the planned Goals and Features on disk, and apply the planned changes to existing entities (`action: modify` or `changeRequest`, routed by zone). Requirements are deferred to Phase 2.5.

### Delegation — never re-derive structural rules

File creation is a **thin wrapper** around the speclan helper. The procedure — `render-new --write`; editing by zone; `stamp-generated` / `updated`; `set-status` — is defined once in `references/entity-content.md` ("Working with the spec tree"). **Follow it.** The helper mints the ID, derives the slug and path, and writes all frontmatter in the tree's format (legacy or OKF). Never compose frontmatter, IDs, slugs or directory paths in this skill — if you find yourself doing so, you've drifted.

This skill only contributes:

1. **HLRD-derived content** — the goal/feature/requirement body text, derived from the plan and the HLRD source, following the project's templates or the body templates in `references/entity-content.md`.
2. **HLRD-specific metadata** — the title, `--owner <owner_value>` (Preflight Step 2.5), the parent, and the goals the plan links (`--goals`, or Phase 3).
3. **Merge rules for `action: modify`** — how to fold HLRD content into existing unlocked entities without breaking invariants. These live in `references/entity-content.md`.

Read `references/entity-content.md` now for the helper procedure, body templates and merge rules.

### Ordering

Always create in this order:

1. **Goals** (any order within the batch — goals are independent).
2. **Parent features** (features with no parent, or whose parent already exists).
3. **Child features** (top-down: a child can only be created after its parent exists).

This order mirrors the reference pipeline's `generateCreationOrder()` logic and prevents dangling parent references.

### IDs

`render-new` mints each ID when it renders the file, collision-free against what is on disk. **Render, write, then render the next**; never reserve or invent IDs in advance.

### Creating a goal

1. **Write the body** with the Write tool to `speclan/.local/tmp/<slug>.body.md` (`references/entity-content.md` section 5), using a template from `speclan/templates/goals/` if one fits, otherwise the Goal body template in `references/entity-content.md`, populated from the plan's `summary` and the relevant HLRD sections. It starts with `# <Title>`.
2. **Render and write:** `render-new --write --type goal --title '<Title>' --owner <owner_value> --by claude-code/<model> --body <project>/speclan/.local/tmp/<slug>.body.md`, as a Bash call of its own (`references/entity-content.md` section 5). It writes the file itself. The helper sets `draft` and the dates.
3. Report `Goal G-### created: <title>`.

### Creating a feature

1. **Write the body** with the Write tool to `speclan/.local/tmp/<slug>.body.md`, using a template from `speclan/templates/features/` if one fits, otherwise the Feature body template in `references/entity-content.md`, populated from the plan's `summary`, user story (derived from HLRD), scope and feature-level acceptance criteria. Keep `# <Title>` and `## Acceptance Criteria` with at least one `- [ ]` criterion, even if the template lacks them.
2. **Render and write:** `render-new --write --type feature --title '<Title>' --owner <owner_value> --by claude-code/<model> [--parent <F-####>] [--goals <G-###,…>] --body <project>/speclan/.local/tmp/<slug>.body.md`, as a Bash call of its own; `--parent` for nested features (including under a locked entry-point or existing feature), `--goals` if the plan already knows the goals (otherwise Phase 3 adds them). The helper creates the folders and writes the file itself.
3. Report `Feature F-#### created: <title>` (and `under <parent> (<status>)` when the parent is locked).

### Modifying an existing entity

If `action: modify`, read the target's zone first (`spec-frontmatter.mjs read <file>` → `data.zone`) and apply the zone table in `references/entity-content.md` section 6:

- **unlocked** — apply the merge rules from `references/entity-content.md`. Key invariants:
  - Never change the entity ID, type, owner or `created`; never change the status by hand (only `set-status`, and this pipeline doesn't move it).
  - Append acceptance criteria, user stories, or success criteria — do not replace.
  - After a body edit: OKF → `stamp-generated <file> --previous <pre-edit copy> --by claude-code/<model>`; legacy → set `updated` to today's `YYYY-MM-DD`.
  - Preserve existing cross-references and markdown links.
- **locked**, HLRD adds new behaviour — create new `draft` children (sub-features or requirements, `render-new --parent <the locked feature>`; for a locked requirement, a sibling under its feature). No CR.
- **locked**, only frontmatter changes (tags, goal links) — a direct frontmatter-only edit.
- **locked**, HLRD changes the agreed body or criterion text — file a Change Request per `../brainstorm/references/change-request-workflow.md`, owned by `filer_value` (the current user), never by the HLRD's author.
- **frozen** (`deprecated`) — no edit, no CR, nothing under it. Skip it and list it in the summary; you may propose reactivation, which happens only on the user's explicit instruction.

Use `Edit` rather than `Write` for modifications so the diff is tractable for the user.

### Failure handling

Track failures in a running list. A single failed entity must not stop the pipeline — continue with the remainder and report all failures in the summary. Classify each failure as:

- `helper-refusal` — `render-new`, `set-status` or the write guard refused (e.g. `PARENT_FROZEN`, `PARENT_NOT_LOCKED`); surface the message, skip. Never work around a refusal.
- `io-error` — surface path + reason, skip
- `validation-error` — the content didn't meet speclan-format rules; surface, skip
- `frozen` — the target is deprecated; skip with a note (not an error)

## Phase 2.5 — Requirements Generation

**Goal:** For each Feature created in Phase 2 (and each existing feature, locked or not, that the plan extends with new behaviour), generate testable requirements derived from the HLRD and the feature's purpose — as a rule of thumb 1–3 (simple), 3–5 (moderate), or 5–7 (complex).

Requirements are generated **per feature**, sequentially, so the agent has fresh context each time.

### Procedure per feature

1. Read the feature file (body directly; status and zone through the helper). A deprecated feature gets no requirements.
2. List its existing requirements: `query.mjs --type requirement --parent <F-####> --full <speclan root>`. If it already has many (roughly seven or more), it likely covers its scope: check what they cover and generate only for what is missing — possibly nothing.
3. Check `speclan/templates/requirements/` for a requirement template; if one exists, use its structure (keeping `# <Title>` and `## Acceptance Criteria`).
4. Assess the feature's complexity (hints, not limits):
   - **Simple** (1–3 requirements): single-purpose features, basic CRUD, straightforward UI.
   - **Moderate** (3–5): multi-faceted features, business logic, integrations.
   - **Complex** (5–7): cross-cutting concerns, security, workflows, multi-system.
5. Derive each requirement from the feature's description, user story, and the relevant HLRD sections. Each requirement must be:
   - **Atomic** — tests one thing.
   - **Testable** — has clear pass/fail criteria.
   - **Traceable** — clearly derived from HLRD content or feature description.
6. **Constraints.** If the HLRD prescribes a platform, technology or architectural boundary that applies to this feature, write it as a constraint requirement of its own (Rule 0 in `references/entity-content.md`), with criteria that check the constraint.
7. For each requirement, write the body (Requirement body template in `references/entity-content.md` or the project template; acceptance criteria as GFM task list checkboxes, `- [ ] AC1: Given X, when Y, then Z`) with the Write tool to `speclan/.local/tmp/<slug>.body.md`, then `render-new --write --type requirement --parent <F-####> --title '<Title>' --owner <owner_value> --by claude-code/<model> --body <project>/speclan/.local/tmp/<slug>.body.md` as a Bash call of its own (`references/entity-content.md` section 5). The helper writes the file under the feature's `requirements/` directory and writes all frontmatter, including the parent link; a locked parent is fine (the requirement is a `draft` child, no CR).
8. Report `Feature F-####: N requirements created`.

**OKF trees:** after the last requirement, run `index-rebuild --root <speclan root>` once (`references/entity-content.md` section 5).

**Prefer fewer high-quality requirements over many vague ones.** Overlap between requirements within a feature is a strong sign to consolidate.

Avoid asking clarifications during this phase — the planning clarifications should have resolved structural ambiguities, and per-requirement questions produce noise. Don't guess either: write an undecided point as `[OPEN: question?]` into the requirement, list it in the final report with a recommended answer and its reason, and move on.

## Phase 3 — Cross-Referencing

**Goal:** Weave inline markdown cross-references into each touched entity's existing prose, establish bidirectional goal contributions for features, and enforce the "inline-only" rule across every entity created or modified in this pipeline run.

Read `references/cross-referencing.md` before starting this phase — it contains the **canonical inline-only contract** (shared across every `speclan-engineering` skill), the "what to link / what NOT to link" rules (TreeView already handles parent/child/sibling), the relative-path rules, the bidirectional goal-contribution procedure, and the post-creation validation step that fails the phase if any entity contains a `## Related`, `## References`, `## See Also`, or `## Links` section.

**This phase is mandatory** — do not skip it even if the pipeline produced only a handful of entities. Coherence across the spec set depends on the inline-linking discipline being applied uniformly.

Process each entity created or modified in Phases 2 and 2.5 once, in this order:

1. Goals — link to features that contribute to them (after features are processed, bidirectionally).
2. Features — identify goal contributions (bidirectional edit), then add inline links to related features and requirements.
3. Requirements — add inline links to related features.

Bidirectional links matter: when a feature is added as a contributor to a goal, update BOTH the goal's contributors list AND the feature's goals list, using the tree's keys (legacy `contributors:` / `goals:`, OKF `x-speclan-contributors:` / `x-speclan-goals:`), replaced in place. These are frontmatter-only edits, allowed on locked specs too; skip a deprecated goal or feature (frozen) and report it. Never weave new links into the body of a locked or deprecated spec.

## Summary

Produce a final report to the user with these counts:

- **Vision/Mission**: `created|updated|unchanged` for each
- **Goals**: `N created, M modified`
- **Features**: `N created, M modified`
- **Requirements**: `N created` (grouped by feature; mark those created under a locked feature)
- **Change Requests**: `N filed` (each with its target)
- **Skipped**: deprecated (frozen) specs the HLRD touched
- **Cross-references**: `N links added`
- **Goal contributions**: `N links added`
- **Failures**: list each failed entity with its classification and a human-readable reason

If there are failures, offer via AskUserQuestion whether to retry the failed entities, edit them manually, or leave them for a later pass.

## Error handling and cancellation

- **User cancels mid-pipeline** (says "stop", "cancel", etc.): stop cleanly, report what was completed and what remains. Do NOT roll back — written files stay.
- **Transient errors** (file system busy, etc.): retry up to 3 times with brief backoff, then classify as `io-error` and continue.
- **Pipeline-stopping errors** (speclan dir became unreadable, catastrophic permission denial): stop, report, ask for guidance via AskUserQuestion.

## References

- `references/vision-mission.md` — Phase 0 procedure, vision/mission guardrails, tone rules, create/update/unchanged logic.
- `references/complexity-levels.md` — Complexity slider definitions, word-count thresholds.
- `references/clarification-patterns.md` — How to translate multi-choice clarifications into `AskUserQuestion` calls.
- `references/entity-content.md` — Working with the spec tree (helper location, status and zone, owner, `render-new`, editing by zone, `set-status`), Goal/Feature/Requirement body templates, merge rules for modify.
- `references/cross-referencing.md` — Inline linking strategy, relative paths, goal-contribution bidirectional edits.

## Related skills

This skill depends on the `speclan` plugin and delegates to:

- `speclan-format` — format rules for both tree formats, and the helper `scripts/spec-frontmatter.mjs` (`read`, `render-new`, `stamp-generated`, `set-status`, `index-rebuild`), which mints IDs and writes all frontmatter.
- `speclan-query` — listing/filtering existing entities by type and status.

Never duplicate logic from those skills — always delegate so the canonical knowledge stays in one place.
