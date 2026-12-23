# Grounding — Phase 0 Classification & Anchoring

Grounding is the difference between a brainstorm that produces sharp specs and one that produces vague ones. A thought like *"what if we added team roles?"* could be a new feature, a CR on an existing auth feature, a new requirement under user management, or not a spec at all — and the downstream pipeline is wasted if the grounding phase picks wrong.

This document covers: (1) the classification taxonomy, (2) the anchoring procedure, (3) how to present the interpretation, (4) how to handle the `not-speclan` exit.

## Contents

- [The seven classifications](#the-seven-classifications)
- [Deprecated anchors](#deprecated-anchors)
- [Anchoring procedure](#anchoring-procedure)
- [Presenting the interpretation](#presenting-the-interpretation)
- [Handling `not-speclan`](#handling-not-speclan)

## The seven classifications

Every thought maps to exactly one of these seven classes. Pick the **narrowest** class that fits — if a thought could be a `feature-extension` or a `new-feature`, prefer the extension when an editable parent exists.

**Requirements before sub-features.** When the gap is 1–3 testable obligations beside an existing feature, locked or not, prefer `new-requirement` under that feature over a new sub-feature. Choose a sub-feature only for a capability with its own user story and several requirements of its own. Its title names what is new and never repeats an existing capability's name (beside an existing "Appointment Booking", grooming extras become "Grooming Add-Ons and Preferences", not "Grooming Appointment Booking").

The class depends on the anchor's **zone** (unlocked `draft | review | approved`, locked `in-development | under-test | released`, frozen `deprecated`), read with the helper (see "Anchoring procedure"). In short: unlocked anchors are edited directly; a locked anchor gets new behaviour as a new draft child and a Change Request only when its agreed text must change; a deprecated anchor gets nothing (see "Deprecated anchors").

### 1. `new-goal`

The thought describes a **strategic outcome** that isn't already a goal in the project, and doesn't cleanly fit under an existing goal.

**Signals:**
- Language about business value, market position, user segment, long-term ambition
- No anchor to an existing feature
- Sentence could be rephrased as "We want to become ____" or "We want ____ to be possible"

**Example:** *"I want this tool to eventually replace JIRA for requirements tracking"* → new-goal.

### 2. `new-feature`

The thought describes a **capability** — something the system would do — that doesn't exist as an entity yet.

**Signals:**
- Language about what users can do or what the system provides
- Fits naturally under an existing goal (anchor to goal) or as a root feature
- Not describing a change to an existing feature

**Example:** *"we should support webhook notifications when specs are approved"* → new-feature.

### 3. `feature-extension`

The thought describes **adding to or changing** an existing feature that's in an editable status (`draft`, `review`, `approved`).

**Signals:**
- Explicit anchor to an existing feature via ID, name, or strong domain overlap
- Thought frames the change as "expand", "also support", "include", "on top of X"
- Anchor's status is editable

**Example:** *"F-1234 should also handle team invitations"* (F-1234 is `draft`) → feature-extension.

If the anchor feature is **locked**, the same thought is a `new-requirement` under it (a `new-feature` sub-feature only when the rule above allows one), created as `draft`, with no Change Request: the lock protects the feature's own text, not the tree beneath it. *"F-1234 should also handle team invitations"* (F-1234 is `released`) → new-requirement under F-1234.

### 4. `new-requirement`

The thought is a **specific testable obligation** that belongs under a specific feature.

**Signals:**
- Language about what must be true, what must happen, pass/fail criteria
- Anchors to a feature (new-requirement cannot be orphaned); the feature may be unlocked or locked, never deprecated
- Narrow in scope — one thing the system must do

**Example:** *"authentication should lock accounts after 5 failed attempts"* (anchor: F-1100 Auth, `draft` or `released`) → new-requirement.

### 5. `requirement-modification`

The thought modifies an existing requirement in an editable status.

**Signals:**
- Anchor to an existing R-#### entity
- Thought frames the change as expanding, tightening, or clarifying existing acceptance criteria
- Anchor's status is editable

**Example:** *"R-0042 should also cover SSO users, not just password users"* (R-0042 is `approved`) → requirement-modification.

If the requirement is **locked**: new behaviour beside it is a `new-requirement` under the same feature (requirements have no children); a change to its own criteria is a `change-request`.

### 6. `change-request`

The thought changes the **agreed text** of a Feature or Requirement in a **locked** status (`in-development`, `under-test`, `released`): an existing criterion is reworded, described behaviour is altered or removed, or the spec text is wrong. That text cannot be edited directly — a CR-#### file is filed next to the target (`change-request-workflow.md`).

**Signals:**
- Anchor to an existing Feature or Requirement
- Anchor's zone is locked
- The thought contradicts or replaces something the anchor already promises, rather than adding beside it

**Not a change request:** an extension (→ `new-requirement` / `new-feature` under the locked anchor), a frontmatter or checkbox change, a content-neutral repair, a defect in the code (the spec stays; the code is fixed), a goal (goals are never locked; edit them directly), or a deprecated anchor.

**Example:** *"the pet sale flow should require microchipping instead of just recommending it"* (R-0042 Microchip Check is `released` and says "recommended") → change-request.

### 7. `not-speclan`

The thought isn't a specification at all. Common cases:

- **Implementation questions** — *"how do I debug this TypeError?"* → answer informally, no pipeline.
- **Queries about existing specs** — *"what's the status of the payment feature?"* → redirect to `/speclan:ask`.
- **Finished requirements docs** — *"I have a PRD to import"* → redirect to `/speclan-engineering:hlrd`.
- **Personal / meta chat** — *"this is hard, can you explain requirements engineering?"* → answer conversationally.

When you classify as `not-speclan`, exit the brainstorm pipeline cleanly and route the user to the right tool or just answer in conversation. Don't force a spec where none belongs.

## Deprecated anchors

A `deprecated` spec is frozen: no edits, no Change Requests, no new children under it. If the thought targets one, say so in the interpretation and offer, via `AskUserQuestion`:

1. **A new spec** that covers the idea (it may replace the deprecated one; its body can link back to it).
2. **Reactivation** of the deprecated spec (status back to `draft`, then ordinary draft edits). Propose it only; carry it out only when the user explicitly instructs it, with `node "<speclan plugin>/scripts/spec-frontmatter.mjs" set-status <file> draft --user-instructed --by claude-code/<model>` (see `../../hlrd/references/entity-content.md` section 6).
3. **Cancel.**

## Anchoring procedure

Anchoring finds the existing entities (if any) the thought is about. It runs in two passes.

### Pass 1 — Explicit ID extraction

Scan the thought for entity ID patterns:

- `G-\d{3}` — Goal
- `F-\d{4}` — Feature
- `R-\d{4}` — Requirement
- `CR-\d{4}` — Change Request

For every match, locate the file via `Glob` (e.g., `speclan/features/**/F-1234*.md`) and `Read` its body. Take its title, lifecycle status and zone from the helper, never from the raw `status:` key (in OKF trees that key is only `draft`/`stable`/`deprecated`): `node "<speclan plugin>/scripts/spec-frontmatter.mjs" read <file> </dev/null` → `data.decoded.title`, `data.lifecycle.status`, `data.zone` (see `../../hlrd/references/entity-content.md`, "Working with the spec tree", sections 1 and 3). These are **anchor entities**.

If the thought mentions an ID that doesn't exist on disk, surface that to the user — they may be remembering an ID wrong. Ask via `AskUserQuestion` whether to search by title instead.

### Pass 2 — Noun-based discovery

If Pass 1 found no anchors, extract 2–3 **salient nouns** from the thought — concrete domain terms, not filler words. Example: *"what if we let users share their shopping carts with friends?"* → `shopping-cart`, `share`, `friends`.

Then `Grep` each noun across `speclan/` with `-l -i` (list files, case-insensitive). Collect the top matches. For each, read title and status through the helper (as in Pass 1) and the first ~20 lines of the body to judge relevance.

Keep the top 3 candidates at most. If several files look equally relevant, prefer:
1. Features over goals over requirements (features are the natural anchor level)
2. Live specs over deprecated ones (a deprecated spec cannot take a change; locked and unlocked specs are both good anchors)
3. The closer domain match in title and overview (an ID says nothing about priority; it only orders the display)

If Pass 2 finds no strong matches, the thought is **free-range** — proceed without an anchor.

## Presenting the interpretation

Once you have a classification and anchor (if any), present it back to the user before entering the exploration loop. The format:

> I read this as **`<classification>`** targeting **`<anchor-description>`**, in the context of **`<project-summary>`**. Does that match what you have in mind?

Concrete examples:

> I read this as a **new feature** targeting a **free-range scope** (no existing feature matches), in the context of a project whose mission is **"help teams track requirements from goals to tests"**. Does that match what you have in mind?

> I read this as a **feature extension** targeting **F-1234 User Authentication** (`draft`), in the context of a project with **3 editable goals and 12 editable features**. Does that match what you have in mind?

> I read this as a **new requirement** under **F-5678 Pet Sales** (`released`), in the context of a project with **an active release in progress**. F-5678's agreed text stays as it is; the new behaviour goes in beside it as a `draft` requirement, so no Change Request is needed. Does that match what you have in mind?

> I read this as a **change request** against **R-0042 Microchip Check** (`released` — its agreed text cannot be edited directly), because you want to change what it already promises. I'll file a CR-#### with the new criterion instead of editing R-0042. Does that match what you have in mind?

Then `AskUserQuestion`:

> Does this interpretation match?

Options:
1. `Yes, proceed` → advance to Phase 1
2. `Close, but let me rephrase` → free-text follow-up; re-run Pass 2 with the new framing
3. `No — different interpretation` → offer 2–3 alternatives as a second `AskUserQuestion`

In no-questions mode (see `../SKILL.md`), state the interpretation and proceed without the question. A `change-request` reading becomes a proposal in the report, not a filed CR, unless the user asked for one.

Keep the interpretation to 3 sentences or fewer. If you can't summarize it in 3 sentences, you haven't grounded it yet — loop back.

## Handling `not-speclan`

When the thought is not spec-shaped, **do not pretend it is**. Exit the pipeline with a clear message:

- **Implementation question:** answer it directly in conversation. Don't invoke any further pipeline phases.
- **Query about existing specs:** say *"This looks like a question about existing specs — try `/speclan:ask` for a richer answer with relationships and hierarchy."* Then either invoke that command or wait for the user's next message.
- **Finished PRD:** say *"This looks like a full requirements document rather than a brainstorm thought — `/speclan-engineering:hlrd` is built for that pipeline and handles vision/mission extraction too."* Then wait.
- **Meta / chat:** answer conversationally, with no pipeline framing.

The brainstorm skill's job is to help the user produce *sharp* specs from *vague* thoughts. If the thought is sharp already or the output isn't a spec at all, the right move is to step aside.
