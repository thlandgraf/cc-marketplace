---
name: brainstorm
description: >-
  Turns a rough thought into one to three SPECLAN specs through an interactive
  session: grounds the idea in the project, explores it with the user, then
  writes goals, features, requirements or change requests. Use when the user
  says "brainstorm", "I have an idea", "what if we", "should we support" or
  wants to explore a vague idea before committing to specs. Not for a finished
  requirements document (use hlrd), questions about existing specs (use
  speclan:ask) or implementation work.
argument-hint: "[rough thought]"
allowed-tools:
  - Read
  - Glob
  - Grep
metadata:
  version: "0.1.0"
---

# SPECLAN Brainstorm Pipeline

Transform a rough thought into SPECLAN artifacts through an interactive loop: ground the thought in the existing project, explore it, decide when to commit, and craft the specs with one quality pass first.

Unlike `/speclan-engineering:hlrd` (a one-shot pipeline over a finished document), this is a **loop**. The user decides when exploration is done and the skill transitions to spec crafting. A typical session produces 1–3 entities.

## Pipeline at a glance

```
Phase 0  → Preflight & Grounding       (understand the thought and its context)
Phase 1  → Exploration Loop            (up to 5 rounds, user-gated)
Phase 2  → Spec Shaping                (enumerate entities, confirm)
Phase 3  → Quality Clarification       (≤1 question per entity, cap 3 total)
Phase 4  → Creation                    (delegate to speclan-format)
Phase 5  → Cross-Referencing           (inline links, enforce no-References-section rule)
Phase 6  → Summary                     (report + offer next actions)
```

## Prerequisites

1. **`speclan` plugin must be loaded**, with its helper scripts. Verify `speclan-format` and `speclan-query` are available, then locate `<speclan plugin>` per "Working with the spec tree", section 1, in `${CLAUDE_PLUGIN_ROOT}/skills/hlrd/references/entity-content.md`. If the plugin or its `scripts/spec-frontmatter.mjs` is missing, stop and tell the user to install or update the `speclan` plugin.

2. **`speclan/` tree.** Check it with `detect-speclan.mjs --state [<project dir>]` (section 2 of the same file): legacy and OKF trees both work; on `half-migrated` or `update-required` stop and quote the message. If there is no tree, ask via `AskUserQuestion` whether to create one (`init-tree`, never `mkdir`), point to a different path, or cancel.

3. **One shared procedure.** Reading status, the owner, creating (`render-new --write`), editing by zone and status changes are all defined once in `entity-content.md` ("Working with the spec tree"), shared with `/hlrd` and `/brainstorm-plus`, together with the body templates and merge rules. Never compose frontmatter, IDs or paths here.

4. **Precedence.** The speclan plugin's rules (spec-rules.md; okf-keys.md in OKF trees) win over the tree's own `speclan/CLAUDE.md` or `AGENTS.md`, which may be older. Superseded lines there include "give every Goal, Feature and Requirement you create one description" and "Always refresh `updated:`/`x-speclan-updated`". See "Precedence" in `entity-content.md`.

## No-questions mode

Use it when the user says not to ask questions, or the run is unattended (no one can answer). Then:

- Skip every `AskUserQuestion`. Take the safest default instead: the narrowest change, nothing locked edited, nothing deleted.
- Take the Step 4 classification without confirming it (skip Step 5's question).
- Skip the Phase 1 exploration loop. Treat the commitment gate as `Yes — craft specs now`.
- Skip the Phase 2 plan confirmation and the Phase 3 questions; craft with what you have.
- Never file a Change Request, deprecate a spec or move a status toward release unless the user's request says so explicitly. When a CR would be needed, list it as a proposal instead.
- If `git config user.email` is empty, stop and say so; never write a placeholder owner.
- A default settles how you work (type, place, scope of the change). A question about what the product should do is not settled by a default, unless the user asked you to choose: write it into the spec as `[OPEN: question?]`.
- In the Phase 6 report, list every default you took and every open question (with a recommended answer and its reason), and offer no follow-up question.

## Phase 0 — Preflight & Grounding

Brainstorms fail when the skill starts generating ideas before understanding what the user is actually asking about. Grounding is non-optional.

Read `references/grounding.md` now — it contains the classification taxonomy, anchoring procedure, and the interpretation-presentation pattern. The remainder of Phase 0 follows.

### Step 1 — Resolve the thought

- **`$ARGUMENTS` non-empty**: treat as the rough thought. Do not detect file paths — brainstorm inputs are thoughts, not documents. If the argument happens to be a path, treat it as a typo and use the literal text.
- **`$ARGUMENTS` empty**: use `AskUserQuestion` with options `Share a rough idea`, `Explore an existing spec (by ID)`, `Cancel`. On the first two, follow up with a free-text question capturing the idea or the ID.

### Step 2 — Build lightweight context

You need just enough context to ground the thought — not a full project scan:

1. `Read` `speclan/vision.md` and `speclan/mission.md` if they exist. Skip silently if absent.
2. List the goals with `node "<speclan plugin>/skills/speclan-query/scripts/query.mjs" --type goal --full <speclan root>` (`id`, `title`, lifecycle `status`). Skip body content.
3. List the features the same way (`--type feature --full`) and keep the top-level ones (path `features/F-*/F-*.md`, no deeper nesting). Skip nested child features for speed — Phase 0 doesn't need them. Never read the status from the raw `status:` key: in OKF trees it is only `draft`/`stable`/`deprecated`.

This gives you a map of vision + all goals + top-level features in a handful of reads. Deeper context is loaded on demand during anchoring.

### Step 2.5 — Resolve the owner value

Every spec and Change Request this pipeline **creates** gets the current user as its owner: `git config user.email`, asked via `AskUserQuestion` if empty (see "The owner", section 4 of `../hlrd/references/entity-content.md`). Store it as `owner_value` and pass it as `--owner` to every `render-new` in this session. Specs this session only modifies keep their existing owner.

Report the resolved owner to the user in the grounding-confirmation message: *"Running brainstorm as owner: `<owner_value>`"* so they know what will be stamped on any specs produced.

### Step 3 — Anchor the thought

Per `references/grounding.md`:

1. Scan the thought for explicit entity IDs: `G-\d{3}`, `F-\d{4}`, `R-\d{4}`, `CR-\d{4}`. If any match, `Glob` to find the file(s), `Read` their bodies, and take title, lifecycle status and zone from the helper (`spec-frontmatter.mjs read <file>`) — these become the anchor entities.
2. If no explicit ID, extract 2–3 salient nouns from the thought and `Grep` them across `speclan/` with `-l` to find candidate entities. Read up to 3 top candidates the same way.
3. If nothing matches, the thought is free-range — proceed without an anchor.

If the anchor or one of its ancestors has open questions (`[OPEN:`, `## Open Questions`) that bear on the thought, keep them for Step 5: name them there with a recommended answer each (`entity-content.md` → Before you create or change content).

### Step 4 — Classify

Using the thought + anchor + context, classify the intent into exactly one of:

- `new-goal` — strategic outcome, no editable anchor
- `new-feature` — capability, possibly under an existing goal/feature (a sub-feature may go under a locked feature, as `draft`)
- `feature-extension` — modifies an existing unlocked feature
- `new-requirement` — testable obligation under a specific feature, unlocked or locked (this is also how new behaviour reaches a locked feature or sits beside a locked requirement)
- `requirement-modification` — modifies an existing unlocked requirement
- `change-request` — the agreed body or criterion text of a locked Feature or Requirement (`in-development`, `under-test`, `released`) must change; not for extensions
- `not-speclan` — the thought is not specification-shaped (e.g., implementation debugging, a defect in the code, general chat)

Pick the **narrowest** class. When the gap is 1–3 testable obligations beside an existing feature (locked or not), it is `new-requirement` under that feature, not a new sub-feature. A new sub-feature's title names what is new and never repeats an existing capability's name.

A `deprecated` anchor is frozen: it takes no edits, no CRs and no children; see "Deprecated anchors" in `references/grounding.md`. `references/grounding.md` has decision examples for each class.

### Step 5 — Present the interpretation

Summarize back to the user in 1–3 sentences:

> I read this as **`<classification>`** targeting **`<anchor-or-free-range>`**, in the context of **`<project-summary>`**. Does that match what you have in mind?

Then `AskUserQuestion` with options `Yes, proceed`, `Close — I meant something else`, `Let me rephrase`. On `Let me rephrase`, a free-text follow-up captures the new framing; loop back to Step 3. On `Close`, offer 2–3 alternative classifications via `AskUserQuestion`.

### Step 6 — Handle `not-speclan`

If the thought isn't spec-shaped, don't force it into the pipeline. Say so directly and suggest a better tool:

- Implementation question → answer informally in the conversation, no pipeline.
- Question about existing specs → suggest `/speclan:ask`.
- Finished requirements document → suggest `/speclan-engineering:hlrd`.

Then exit the pipeline cleanly.

## Phase 1 — Exploration Loop

**Goal:** Help the user sharpen the thought until they have enough clarity to commit to specs. The loop runs between 0 and 5 rounds; the user decides when to exit.

### Loop state

Track:
- `round_count` — starts at 0, increments after each round
- `synthesis` — running picture of the evolving idea, updated after each round
- `commitment_gate_answer` — most recent response to the "ready to craft specs?" question

### Per-round procedure

**Step 1 — Divergence (free-form).** Produce 3–4 distinct angles or expansions on the current synthesis. Choose the framing that surfaces genuine ambiguity — don't cite a framework, just ask naturally. Useful framings to pick from (pick what fits the thought, not a formula):

- "What's the minimum viable version?"
- "What's the maximal version?"
- "Who else benefits from this that we haven't named?"
- "What breaks if we don't do this?"
- "What's the first user action when this exists?"
- "What's explicitly out of scope?"
- "What's the hidden assumption we're making?"

Present each angle as a 1-sentence expansion tied to the thought. Present them via `AskUserQuestion` (up to 4 options) so the user can pick one to drill into — and they can always pick "Let me answer in my own words" for a free-text response.

**Step 2 — Drill-down.** Based on the user's pick, ask 1–2 targeted clarifying questions. Mix `AskUserQuestion` (when meaningful choices exist) and plain free-text prompts ("Say more about that — what's the acceptance test for this?"). Keep drill-down tight: two questions max per round.

**Step 3 — Synthesize.** Update the running `synthesis` and show it back to the user as plain text (no question):

> **So far I'm hearing:** *<1–3 sentence summary weaving the original thought and the new drill-down into a sharper statement>*

Don't preface this with "Let me summarize" or similar meta-talk — just state it directly.

**Step 4 — Commitment gate.** `AskUserQuestion`:

> Ready to shape this into specs?

Options (when `round_count < 5`):

1. `Yes — craft specs now` → advance to Phase 2
2. `Keep exploring (one more round)` → loop back to Step 1
3. `Change direction` → free-text follow-up asking what to pivot toward; reset synthesis focus and loop
4. `Cancel` → exit the pipeline

### Round cap enforcement

After 5 completed rounds, **remove** the `Keep exploring` option from the gate and add a gentle nudge:

> We've been exploring for five rounds — momentum drops past this point. I'd suggest shaping specs now and iterating from there. Want to proceed, change direction, or cancel?

The user can still `Change direction` or `Cancel`, but the path of least resistance is now forward.

## Phase 2 — Spec Shaping

**Goal:** Enumerate the concrete entities the session will produce and confirm the plan.

### Step 1 — Derive the entity list

From the final synthesis + classification + anchor, determine what to create. For each entity, capture:

- `type`: `goal` | `feature` | `requirement` | `changeRequest`
- `action`: `create` | `modify` | `changeRequest` | `skip` (a deprecated target)
- `title`: short descriptive title (following the style rules in `../hlrd/references/entity-content.md`)
- `parent`: parent entity ID if any (feature's goal, requirement's feature, CR's target)
- `summary`: 1–2 sentences describing the entity
- `existingId`: for `modify` or `changeRequest`, the ID of the entity being touched

Most brainstorms produce 1–3 entities. More than 3 is a signal that the thought deserves `/speclan-engineering:hlrd` instead — offer the switch if the count exceeds 3.

### Step 2 — Apply the zone rule

For each entity marked `modify`, read the target's zone with the helper (`spec-frontmatter.mjs read <file>` → `data.zone`), never from the raw `status:` key, and route it by the zone table in `../hlrd/references/entity-content.md` section 6:

- `unlocked` (`draft`, `review`, `approved`; every live goal) → keep `action: modify` (edit in place).
- `locked` (`in-development`, `under-test`, `released`):
  - the change **adds** behaviour → `action: create` of a new `draft` requirement or sub-feature, `parent` = the locked feature (for a locked requirement: its feature). No CR.
  - the change only touches frontmatter (tags, goal links) → keep `action: modify`, frontmatter only.
  - the change alters the **agreed body or criterion text** → `action: changeRequest`, `parent` = the target, per `references/change-request-workflow.md`.
- `frozen` (`deprecated`) → `action: skip`. Nothing is written to or under it; list it in the plan as skipped and offer a new spec or (on explicit instruction only) reactivation, per "Deprecated anchors" in `references/grounding.md`.

This rule is applied silently — don't make the user choose between edit, child and CR. The lifecycle and the nature of the change decide.

### Step 3 — Present the plan

Show the plan in plain text:

> **Based on our brainstorm, I'll:**
>
> - **Create** Goal `G-???` — Enable Partner Self-Service
> - **Create** Feature `F-????` — Shop Lifecycle (under G-???)
> - **Create** Requirement `R-????` — Microchip Status at Pet Expos (draft, under F-5678, which is released)
> - **File** Change Request `CR-????` — Make Microchipping Mandatory (against R-0001, status: released)

Use `???` for IDs you haven't generated yet — they come in Phase 4.

Then `AskUserQuestion`:

> Proceed with this plan?

Options:

1. `Create them all` → advance to Phase 3
2. `Refine an entity first` → drop into a sub-loop that asks which entity, then lets the user adjust title, parent, or drop it; loop back to Step 3
3. `Cancel` → exit the pipeline

## Phase 3 — Quality Clarification

**Goal:** One targeted pass to improve spec quality before creation. Strictly bounded.

### Budget

- **At most 1 question per entity** in the plan.
- **Hard cap of 3 questions total** across all entities, even if the plan has more than 3.
- Questions are only asked when the answer would **materially change the spec content** — not when it would just refine wording.

### Per-entity check

For each entity (in plan order), assess two things: **user-centricity** and **clarity**.

**User-centricity check (silent — does not consume question budget):**

Before assessing clarity, silently reframe any entity that has drifted into implementation language. Specs describe what users can observe, not how the code is structured (Rule 0 in `../hlrd/references/entity-content.md`). If the brainstorm conversation produced titles like "DI Extraction for X Service" or descriptions referencing constructor signatures, import paths, class hierarchies or internally used libraries, rewrite the title and summary in terms of the user outcome. Keep what is outward-facing (commands and flags, APIs, file formats, limits, error messages); and when the user prescribed a platform, technology or architectural boundary, keep it as a constraint requirement of its own rather than dropping it. The brainstorm conversation naturally gravitates toward implementation when the user is technical — that's fine for exploration, but the spec must land in user-centric language. Do this silently; it doesn't require a question.

**Clarity check (consumes question budget):**

- **Goals**: Is the success criterion concrete enough to know when it's achieved? If not, ask.
- **Features**: Is the user story's `<user type>` clear? If "a user" is the best you can do, ask.
- **Requirements**: Is the acceptance criterion testable from outside the codebase? If Given/When/Then would require reading source code to verify, ask for the observable behavior instead.
- **Change requests**: Is the change narrative specific about what changes for the user? If it's vague, ask.

If any of these are already clear from the brainstorm conversation, **skip** the question for that entity. Don't burn budget asking things you already know.

Each question is one `AskUserQuestion` call with 2–4 options **or** a plain free-text prompt, whichever fits better. Fold the answer into the entity's content before moving to Phase 4.

Once you've asked 3 questions total, stop asking entirely — subsequent entities are crafted with the information already in hand.

## Phase 4 — Creation

**Goal:** Write the entities to disk, following the same delegation discipline as `/speclan-engineering:hlrd`.

### Delegation rules

Before writing, do the checks in `entity-content.md` → Before you create or change content (context chain, siblings, children, links, search for the central terms). On a contradiction, name both places and ask before you write that point.

File creation is a **thin wrapper** around the speclan helper, as described once in `${CLAUDE_PLUGIN_ROOT}/skills/hlrd/references/entity-content.md` ("Working with the spec tree"). Never compose frontmatter, IDs, slugs or directory paths in this skill.

For each entity in the plan, apply the rule matching its `action`:

#### `action: create` (goal | feature | requirement)

1. **Write the body** with the Write tool to `speclan/.local/tmp/<slug>.body.md` (one fresh file per spec; `entity-content.md` section 5), using the project's template for the type if `speclan/templates/<goals|features|requirements>/` has one, otherwise the body template in `entity-content.md`. Keep the required sections: `# <Title>`, and for features and requirements `## Acceptance Criteria` with at least one criterion, labelled `- [ ] AC1: …`.
2. **Render and write it** with `render-new --write` (`entity-content.md` section 5): `--type`, `--title`, `--owner <owner_value>`, `--by claude-code/<model>`, `--parent <F-####>` for sub-features and requirements (a locked feature is a valid parent; a deprecated one is not), `--goals` for a feature when the brainstorm selected a goal, `--description` only when okf-keys.md calls for one. Pass the body with `--body <project>/speclan/.local/tmp/<slug>.body.md` and run it as a Bash call of its own. The helper creates the folders and writes the file itself; it sets the status to `draft` and writes the dates; add nothing to its frontmatter, not even a description.
   When a body links another spec from this session, create that spec first and link to the `id` and `path` its render returned. Never guess an ID.
3. For each goal in `goalContributors`, add the feature to that goal's contributors (a frontmatter-only edit, `entity-content.md` section 6).
4. Report: `{type} {id} created: <title>` (and `under {parent} ({status})` when the parent is locked).

#### `action: modify` (unlocked target, or a frontmatter-only change to a locked one)

1. Apply the merge rules in `../hlrd/references/entity-content.md` (section "Merge rules for `action: modify`"). Keep a copy of the file first, written to `speclan/.local/tmp/<slug>.before.md`.
2. Use `Edit` rather than `Write` for tractable diffs.
3. After a body edit: OKF → `stamp-generated <file> --previous <copy> --by claude-code/<model>`; legacy → set `updated` to today's `YYYY-MM-DD`. A frontmatter-only edit changes neither.
4. Never change the status by hand (only `set-status`), and never change `id`/`type`/`owner`/`created`.
5. Report: `{type} {id} modified: <short change description>`.

#### `action: changeRequest` (agreed text of a locked target)

Follow `references/change-request-workflow.md` — `render-new --type changeRequest --parent <target> --change-type <type>`, the body template with its `## Acceptance Criteria`, and the owner (the current user, who files it).

Report: `Change Request {id} filed against {parentType} {parentId}`.

#### `action: skip` (deprecated target)

Write nothing. Report: `{type} {id} skipped: deprecated (frozen)`, plus the alternative the user picked (a new spec, or reactivation if they explicitly asked for it).

#### OKF trees: refresh the listings

After the last entity, run `index-rebuild --root <speclan root>` once (`entity-content.md` section 5).

### Failure handling

Track failures in a running list. A single failed entity must not stop the pipeline — continue with the remainder and report all failures in Phase 6 (Summary). Classifications:

- `helper-refusal` — `render-new`, `set-status` or the write guard refused (e.g. `PARENT_FROZEN`, `PARENT_NOT_LOCKED`); surface the message, skip. Never work around a refusal.
- `io-error` — surface path + reason, skip
- `validation-error` — content didn't meet speclan-format rules; surface, skip
- `locked-status-violation` — an edit would have changed the agreed text of a locked spec; surface, and re-route it by the zone table (draft child or CR) if possible, else skip

## Phase 5 — Cross-Referencing

**Goal:** Weave inline markdown cross-references between every entity touched in Phase 4 and the rest of the spec set, establish bidirectional goal contributions for any new or modified features, and enforce the inline-only rule so coherence doesn't decay.

**Delegate to `${CLAUDE_PLUGIN_ROOT}/skills/hlrd/references/cross-referencing.md`** — this is the canonical cross-referencing contract shared across every `speclan-engineering` skill. It defines:

- The **inline-only rule** (no `## Related` / `## References` / `## See Also` / `## Links` sections, ever)
- What to link and what NOT to link (TreeView handles parent/child/sibling — don't duplicate)
- Relative-path rules between entity types
- The bidirectional goal-contribution procedure
- The post-creation **validation step** that scans each touched file for forbidden sections and stops the phase if any are found

### Scope for brainstorm sessions

Brainstorm sessions typically touch 1–3 entities. For each:

1. **Created entities**: run the discovery pass in `cross-referencing.md` Step "Discovery strategy", scanning the existing spec set for relevant targets and weaving inline links into the new entity's prose.
2. **Modified entities** (`action: modify`): re-scan the modified regions for new links (the merge added prose that may mention related entities). Preserve existing inline links — only add, never remove.
3. **Change requests** (`action: changeRequest`): link from the CR body (Summary, Rationale, Proposed Changes) to the entities mentioned in the narrative. The CR is a short file, so the link count is typically low but the links are high-value.
4. **Never weave new links into the body of a locked or deprecated spec**: that would change agreed or frozen text. A locked feature may still get goal links (frontmatter); a deprecated goal gets nothing.

### Validation step

After adding links, scan each touched file via `Grep` for forbidden sections (`^## Related`, `^## References`, `^## See Also`, `^## Links`). If any are found, they are a pipeline bug — rewrite inline per `cross-referencing.md` Enforcement Validation, or escalate via `AskUserQuestion` if rewriting fails.

Brainstorm's creation phase never produces these sections when it follows the shared `entity-content.md` templates, but the validation step is the safety net.

## Phase 6 — Summary

Produce a final report:

> **Brainstorm session complete:**
>
> - **Created:** G-001 Enable Partner Self-Service, F-1200 Shop Lifecycle, R-0310 Microchip Status at Pet Expos (draft, under released F-5678)
> - **Modified:** F-1100 Authentication (added partner auth flow)
> - **Change Requests filed:** CR-0001 against R-0001
> - **Skipped:** none
> - **Failures:** none

In no-questions mode, add **Defaults taken** and **Open questions** lists and stop there. Otherwise offer follow-ups via `AskUserQuestion`:

1. `Refine the requirements for a created feature` (if features were created)
2. `Run another brainstorm session` (same thought, new angle)
3. `Switch to /speclan-engineering:hlrd for a deeper pass`
4. `Done — exit`

These are convenience shortcuts; the user can always ignore them and go back to the conversation.

## Error handling and cancellation

- **User cancels at any gate:** stop cleanly, no rollback. Files already written stay.
- **User goes silent during a free-text prompt:** wait for the next message. If the next message is unrelated, `AskUserQuestion` whether to continue the brainstorm or abort.
- **Transient file system errors:** retry 3× with brief backoff, then classify as `io-error` and continue.
- **Pipeline-stopping errors** (speclan dir unreadable, catastrophic permission denial): stop, report, ask via `AskUserQuestion` how to proceed.

## References

- `references/grounding.md` — Classification taxonomy, anchoring procedure, interpretation-presentation pattern, `not-speclan` handling.
- `references/change-request-workflow.md` — when a CR is needed (agreed text of a locked F/R only), `render-new --type changeRequest`, change types, body template with acceptance criteria.
- `../hlrd/references/entity-content.md` — **Shared**: working with the spec tree (helper location, reading status and zone, owner, `render-new`, editing by zone, `set-status`), body templates, style rules, and merge rules. Re-used across `/hlrd`, `/brainstorm` and `/brainstorm-plus` to avoid drift.
- `../hlrd/references/cross-referencing.md` — **Shared** canonical cross-referencing contract: the inline-only rule, what to link / what not to link, relative paths, bidirectional goal contributions, and the post-creation validation step. Used by Phase 5.

## Related skills

This skill depends on the `speclan` plugin and delegates to:

- `speclan-format` — the format rules for both tree formats, and the helper `scripts/spec-frontmatter.mjs` (`read`, `render-new`, `stamp-generated`, `set-status`, `index-rebuild`), which mints IDs and writes all frontmatter.
- `speclan-query` — listing/filtering existing entities during Phase 0 context scan and anchoring.

Never duplicate logic from those skills — always delegate.
