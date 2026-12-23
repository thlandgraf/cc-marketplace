<!--
Generated from SPECLAN's own rules for OKF-format trees (rules version 0.10.0). Do not edit here.
Where it names SPECLAN MCP tools or the extension, those stay the preferred way; the plugin's own scripts are the fallback.
-->

# SPECLAN Specifications (OKF format)

`speclan/` holds this project's specifications: Markdown with YAML frontmatter, Goals → Features → Requirements, a status lifecycle, and Change Requests for locked specs. Read these rules before reading, editing or creating anything here; they bind all agents and humans. Specs say WHAT, not HOW.

## Entities

`Goal G-### → Feature F-#### (tree of sub-features) → Requirement R-####`; `ChangeRequest CR-####` changes a locked Feature/Requirement; `Template` (UUID v4). These five are the whole set: never create Scenario/AcceptanceCriterion/Test entities or `S-`/`AC-`/`T-` IDs. Acceptance criteria are a checkbox list in a body.

## Reading and writing in context

The tree exists so that agents understand what users want. The path from root feature to spec is its context chain.
- **Read** a spec with: all ancestor features, the goals on that path (the why, not implementable themselves), the product-wide root feature if there is one, and linked specs it depends on.
- **Inheritance:** what a feature states binds everything beneath it, at any status except `deprecated`. A child makes it concrete, never cancels it; an exception is named in the ancestor's statement.
- **Say it once**, at the highest place where it is fully true; never repeat an ancestor's statement. Rule for several branches → own spec, linked from each affected spec outside its branch (no link = does not apply there). Rule for the whole product → the one product-wide root feature.
- **Placement:** a child is a part of what its parent describes, and the whole path is true for it. Fits two places → where users would look, link from the other.
- **Before creating or changing content**, check: path, siblings, children (all specs beneath when an inherited statement changes), links in both directions, and search the tree for the central terms.
- **Contradiction found:** name both places, propose a solution, wait for a person; don't implement or write on about that point; never silently pick a side.
- **Undecided:** never invent an answer. Mark it `[OPEN: question?]` in the text or list it under `## Open Questions`, whichever reads better. Fine in `draft`/`review`; settle them before `approved`. The user decides, nothing blocks the step: asked to approve, name the open questions, then follow the user; never approve such a spec on your own.
- **Using a spec with open questions** (deriving facts, answers, specs or tests from it; before implementing): point them out, also relevant ones on its path, and ask the user to settle them. For each, look through the related specs and propose the best solution as **recommended**, with reason and sources. Once answered: remove the question text (and an emptied `## Open Questions`) and state the answer as ordinary spec text where it belongs, in the same edit, never as Q&A (locked → CR). Left open → say what in your result depends on it.

## OKF format

This tree is an OKF v0.3 bundle (SPECLAN profile). Layout, filenames, slugs and bodies follow the rules below; only frontmatter differs: SPECLAN keys carry `x-speclan-`, `type` is prose-cased, the lifecycle is `x-speclan-status`. Every file you write uses exactly these keys; unprefixed SPECLAN keys block the whole tree. Keep unknown keys byte for byte.

- `speclan/index.md` = bundle marker, not a spec: never move/delete it or change `okf_version`/`x-speclan-profile`; its `title`/`description`/`license` belong to the user (change only on request).
- `index.md` and `log.md` are reserved at every level, never specs. SPECLAN generates the listings (root, `goals/`, `features/`, each feature dir; first line `# Specification Index`) and the CR history (`log.md` per spec, `index.md` per `change-requests/`). Never edit, create, move or delete them; stale → leave it or ask the user to run "SPECLAN: Rebuild Specification Indexes" / "SPECLAN: Rebuild Change Request History". An `index.md` outside CR dirs with another first line is the user's own: don't overwrite.
- `description` (optional): metadata, never content: one line, ≤ ~120 chars, "role; reading hint" (e.g. `"Umbrella feature for the payment methods; read when adding a payment method."`; either part may be missing). Never restate the body, criteria, title, status or IDs. Set it only when title and place in the tree do not already say it; none on Change Requests; a template's says what it is for and when to choose it. Quote it if it contains `: ` or ` #`. Frontmatter: fine on locked specs, no `updated`. A description that summarises content: rewrite or remove it when you next edit that spec.
- Never add a top-level `resource`; keep one the user set.

**Status pair** (specs and CRs; templates have neither key). `x-speclan-status` alone decides unlocked/locked/frozen; missing/invalid = locked. `status` is derived, never read; set both in the same edit:

| `x-speclan-status` | `status` (spec) | `status` (CR) |
|---|---|---|
| draft, review | draft | draft |
| approved, in-development, under-test | stable | draft |
| released | stable | deprecated |
| deprecated | deprecated | deprecated |

**Status history.** Every status switch appends ONE entry to `x-speclan-status-history` in the same edit: `{"status": "<new>", "from": "<old>", "at": "<now>", "by": "<tool>/<model>"}` (`at` = quoted local RFC 3339 with offset, e.g. `"2026-12-11T00:13:00+01:00"`, `Z` only at offset 0). Absent key → add a block list. Append only; never edit/reorder/remove entries, never add one without a switch (new specs start empty), never write `inferred`. `log.md` status lines are generated from it.

**Trust.** After changing body text set `generated: {"by": "<tool>/<model>", "at": "<now, local RFC 3339 with offset>"}` (replace only that line). Not for frontmatter-only edits or ticks. Never add, edit or remove `verified` — only a person confirms text (approving, or "SPECLAN: Confirm Spec Text"). If the root `index.md` has `x-speclan-require-human-review: true`: never move a spec from draft/review/approved/deprecated into in-development/under-test/released unless a `verified` entry with `by: human:…` and `at` ≥ `generated.at` exists; otherwise ask the person to confirm first. Moves inside the locked zone are not gated.

**Provenance & review date.**
- `sources`: SPECLAN adds an entry to specs from Infer Specs, HLRD import and CR merges. Never remove/edit entries or their `[^<id>]` footnotes. When you derive a spec from a document or code, add ONE entry: `{"id": "<lowercase-hyphen ≤64>", "resource": "<https URL | /path from tree root>", "title": "<short>"}`; outside the tree only `https://` (code at a fixed commit) or, for a spec converted from a repository file (spec-kit, BMAD), `repo:<path from the repository root>`; never `../`, `file:` or local absolute paths.
- `stale_after`: quoted `'YYYY-MM-DD'` or RFC 3339 with offset, ONLY when the user gives the date; frontmatter edit (no `generated`), never on deprecated specs.

## Tree

```
speclan/
├── index.md                       OKF bundle marker + generated listing
├── artifacts/                     project shelf, no governance, any depth
├── goals/G-###-slug.md
├── features/F-####-slug/F-####-slug.md        self-named dirs, nest freely
│   ├── artifacts/                             spec artifacts
│   ├── requirements/R-####-slug/R-####-slug.md (+ artifacts/, change-requests/)
│   └── change-requests/CR-####-slug.md (+ artifacts/) — CR files never move
└── templates/<goals|features|requirements>/<slug>.md
```

- Parent/child = filesystem; a Requirement hangs under exactly one Feature (leaf or not); a file is named like its dir.
- Links: the sentence around a link should say how the specs relate; anywhere in `speclan/`, ALWAYS relative; external URLs free; NEVER link into source code.

## Slugs (NON-NEGOTIABLE)

Slug = short form of the title, kebab-case `a-z0-9-`, ≤20 chars, no leading/trailing hyphen. Never cut or reword the title to fit.
- Take the title's leading words, cut at a word boundary; if they are filler ("Support for…") take the distinctive words in order. Only words of the title, no invented abbreviations. `Support for Windows Long Paths` → `windows-long-paths`.
- Transliterate: ä→ae ö→oe ü→ue ß→ss, drop accents. `/ _ .` separate words. Empty → bare `<id>.md`.
- Slug changes only with the title; never rename to shorten old slugs. Tools fall back to the bare ID if a path gets too long. Tool-made slugs win.

## IDs (NON-NEGOTIABLE)

`G-###`, `F-####`, `R-####`, `CR-####`; templates UUID v4. The ID is in `x-speclan-id` and the filename (templates: slug only). Random, collision-checked against the whole tree, end-biased: a random 5–95 above the highest sibling (first sibling 5–95). The ID is the display order among siblings. Never pick by hand: use MCP `speclan_create`, else the `speclan-id-generator` skill.

## Frontmatter

```yaml
x-speclan-id: F-1234
type: Feature                    # Goal|Feature|Requirement; CRs: Change Request; templates: no type
title: Human Title
description: "Read before changing the checkout flow."   # optional: role; reading hint, never content
status: stable                   # derived, see Status pair
x-speclan-status: approved
x-speclan-owner: alice@team.io
x-speclan-created: '2026-05-08'  # quoted
x-speclan-updated: '2026-05-08'
tags: []                         # optional
```

- `x-speclan-owner`: a responsible human, never an agent: the person you work for (`git config user.email`); for a spec derived from a user's document, that document's git author, else the current git user. Unknown → ask, never invent/placeholder. Kept on edits; changes only on deliberate handover. CR owner = who files it.
- `x-speclan-updated` = last CONTENT change (body or criterion text, incl. a CR merge that changes the body; a deprecation or artifact merge does not). Status, ticks, other frontmatter, content-neutral repairs, fan-out and exemptions do NOT touch it. New spec: today in both dates.
- Feature: `x-speclan-goals` (optional, authoritative), `x-speclan-requirements` (optional, informal overview), `x-speclan-features` (optional). Child lists never beat the filesystem.
- Goal: `x-speclan-contributors` = features naming this goal in their own `x-speclan-goals` (not inheriting sub-features); derived, kept in step. Legacy `x-speclan-features` on goals: read, never write.
- Goal–Feature links are informal: top-level features link; sub-features inherit and may add another goal; empty lists are fine. Never write `bundlePath`.
- Template: `x-speclan-id` (UUID) and NO `type` (that is what marks a template; never add one, and give each spec made from it its own `type`); `title` (≤100), `x-speclan-owner`, `x-speclan-created`, `x-speclan-updated`; no status pair and no lifecycle (never add `x-speclan-status` or `status`); `x-speclan-template-for`, `x-speclan-is-system-template`, `tags` optional; slug rule applies.
- CR: `x-speclan-parent-id`, `x-speclan-parent-type: feature|requirement`, `x-speclan-change-type`; merge/close writes `x-speclan-merged-at`, `x-speclan-merged-by`, `x-speclan-closed-reason` (`rejected|cancelled|superseded|duplicate|obsolete`), `x-speclan-superseded-by`, `superseded_by`.
- Replaced Goal/Feature/Requirement: in the same edit that deprecates it, set `x-speclan-superseded-by: <successor ID>` and `superseded_by: <relative path to the successor file>` (successor not deprecated; MCP: `speclan_transition` `to: deprecated`, `superseded_by: <ID>`); never later. Optionally, in that same edit, `x-speclan-closed-reason` (`rejected|cancelled|superseded|duplicate|obsolete`), only when the user gives the reason.

## Status

`draft → review → approved → in-development → under-test → released → deprecated`. Goals: `draft → review → approved → deprecated`, never locked, no CRs.
- in-development = not fully built; under-test = built, ready for human tests. Only `approved` specs get implemented.
- Moves: forward one step only; backward freely within the unlocked zone and within the locked zone; locked → unlocked never (use a CR); unlocked → `deprecated` directly; locked → `deprecated` only by merging a deprecation CR; `deprecated → draft` = reactivation: status pair + one history entry, and remove `x-speclan-closed-reason` if present; nothing else; `x-speclan-superseded-by` / `superseded_by` stay.
- Parent and child statuses are independent (children may lead or lag; released parent + new draft child is fine). Never derive or "fix" one from the other.
- Every switch: set the status pair and append the history entry (see OKF format). Agents may set `draft`…`under-test` (incl. `approved`), subject to the human-review gate. `in-development → under-test` once every criterion is `[~]`, or the open `[ ]` ones can't be proven by an agent (human-only judgement, or no e2e/unit test possible) — name them and why. `released`, `deprecated`, reactivation: only a human or an agent explicitly told to; otherwise propose.
- Retire, never delete: deletion is a manual tool convenience, not a method step; agents never delete on their own. Asked to delete a spec: explain this, propose deprecation, wait for a yes. When replacing, see the successor keys above and link back from the successor.

## Edit modes

| Zone (`x-speclan-status`) | Statuses | Frontmatter | Checkbox marker | Body / criterion text |
|---|---|---|---|---|
| unlocked | draft, review, approved | edit | edit | edit (no CRs here) |
| locked | in-development, under-test, released | edit | edit | **CR required** |
| frozen | deprecated | no | no | no |

- Always allowed on locked specs without CR: frontmatter (incl. your own keys), except `id`, `type`, `title`, `created`, a CR's parent and change type, and keys with their own rules (status, history, trust, successor, closed reason; `sources` only appended); checkbox markers; content-neutral repairs (link fixes, re-pointing after move/rename/archive, meaning-preserving spelling/formatting, `# Title` made equal to `title`, missing `AC<n>: ` labels); spec hygiene (merging a CR; fan-out = splitting into sub-features/requirements, moving text and criteria with their markers, re-pointing links; the source keeps its ID, status and main concern, is NEVER deprecated, and a requirement moves into the new sub-feature if one is needed). Test: a reader sees the same rules, maybe arranged differently. In doubt → CR.
- New children under a locked parent: create sub-features/requirements directly at `x-speclan-status: draft`, no CR — the RECOMMENDED way to record extensions. Optionally append the ID to the parent's child list; parent `updated` unchanged. Not under `deprecated` parents. Changing the parent's own text still needs a CR.
- Frozen: no edit at all except (1) the **Migrate to OKF** helper (frontmatter key spelling only, no CR, no `generated`, keeps `x-speclan-updated`; never convert formats by hand) and (2) removing a deleted goal's ID from `x-speclan-goals` and striking its links (no CR, no `generated`, `x-speclan-updated` kept); both also apply to locked specs.

## Change Requests

- Only for locked Features/Requirements; file under the parent's `change-requests/`, new CR `x-speclan-status: draft` + `status: draft`, `type: Change Request`. Never emit legacy `pending|merged|closed`.
- Don't file CRs for: unlocked specs (edit directly), frontmatter, ticks, content-neutral repairs, spec hygiene, pure extensions (use draft children).
- Statuses mean the same as for specs. A CR on a locked spec is merged only once the CR itself is locked (implementation begun, `in-development`+); the parent gets the less finished of both statuses (`in-development` CR into `released` feature → feature `in-development`). A CR and parent both unlocked may be merged with each other.
- A deprecation CR also hands the removal of the implementation to the implementing agent.
- Merge = work in only the user-facing change (no rationale/notes/log) at the right place, replacing old text; join + de-duplicate criteria keeping markers (a replacing criterion takes the old one's place with its own marker); SPECLAN marks merged text (inserted paragraphs and sentences, new and replacing criteria; not reworded text) with a `[^CR-####]` footnote and adds a `sources` entry for the CR — keep both, never write an inline `(CR-####)` marker; parent `x-speclan-updated` = today when the merge changed the body.
- The merge ends the CR. Finish a CR ONLY through SPECLAN's Merge or Close (extension or MCP), never by setting its status by hand; that writes status pair, metadata and `superseded_by`. A CR file never moves, renames or gets deleted; `released` = merged, `deprecated` = closed; finished CRs are read-only. Staged files become canonical on merge. CRs in an old `_archived/` dir are ordinary CRs: leave them.
- `x-speclan-change-type` is informal, nothing depends on it: `enhancement` (changes agreed behaviour) · `bugfix` (spec text was wrong) · `breaking` (breaks promises, review carefully) · `deprecation` (retires parent) · `documentation` (explanatory text only) · `artifact` (stages artifacts).

## Body

GFM after the frontmatter. `# Title` = frontmatter title; `description` in the frontmatter (see OKF format).

| Type | Required | Recommended |
|---|---|---|
| Goal | `# Title` | `## Overview`, objective + success measure |
| Feature | `# Title`, `## Acceptance Criteria` | `## Overview`, `## Scope` (in/out), `## User Stories` |
| Requirement | `# Title`, `## Acceptance Criteria` | `## Overview` |
| CR | `# Title`, change section, `## Acceptance Criteria` | `## Overview` |

`## Acceptance Criteria` always holds a checkbox list (≥1). A project template for the type replaces the recommendations; required sections stay.

**WHAT, not HOW.** WHAT = anything a user can observe, incl. outward interfaces (commands, flags, APIs, file formats, limits, errors). HOW = internals (modules, classes, libraries, algorithms, DB schema) → code, docs or artifacts. Phrase non-functionals as outcomes ("paths < 260 chars"). A HOW that is a project constraint/guardrail (platform, technology, boundary) is a valid requirement.

**Structure.** Feature = a self-contained capability a user would name; split into sub-features along building blocks/components (CRs then attach precisely); complex functionality → umbrella feature. Requirement = one independently checkable promise + criteria, no children (too big → promote to sub-feature). Give well-formed, self-contained requirements their own entry; a vague statement ("fast") may stay in feature text until it becomes concrete (ms, size…), then factor it out; add late requirements under the existing feature. A long spec signals: factor out requirements/sub-features or add siblings.

## Acceptance criteria

The section is ordinary spec text; only the leading marker is progress. Exactly seven markers, never invent others:
`[ ]` open · `[x]` done · `[f]` failed · `[~]` in progress · `[>]` deferred · `[-]` canceled · `[!]` important.
Agents: `[~]` only on evidence (passing test, or a successful AI walk of the real product, e.g. via browser extension); `[f]` on evidence of failure; `[>]`/`[-]` only when told. `[x]`/`[!]`: humans only, never an agent, not even on instruction. Changing a criterion's text or adding/removing one is a body change (CR when locked).
**Labels (optional, wanted):** start each criterion with `AC<n>: ` (`- [ ] AC1: …`), so code can refer to `R-1234 AC1`. The number is a name, not the position: editing the list never renumbers, never reuse a removed number; new criterion = highest + 1; reworded keeps its number. **CR merge and fan-out:** search code and tests for the spec ID. Nothing cites it, or you update the code in the same work → number every changed list anew from `AC1` in list order and update all references (code, tests, other specs) in one pass. Code cites it and you do not update it → keep existing numbers, new criteria = highest + 1. Criteria moved to another spec are numbered there. Unlabelled list you edit or implement → number it in its current order (allowed on locked specs without CR, no `updated`). Not an ID: `AC-####` stays forbidden.

## Artifacts

- Spec artifacts (`artifacts/` beside a Feature/Requirement/CR; backing files, not part of the body): unlocked → copy/delete directly; locked → never directly: a CR (`artifact`) stages `<base>.CR-####-<slug>.<ext>`, canonical only after merge (never treat a staged name as canonical); deprecated → none. A removal CR's body starts with "`<file>` was deleted — describe what implications this has on the specification." — fill it in, keep it.
- Project artifacts (`speclan/artifacts/`): direct file ops always, any spec status; folders nest freely; link with plain relative links (not tracked as relations).
- Filenames in any `artifacts/`: Unicode letters/digits + `. - _` (others → `-`); base ≤120, ext ≤30 code points; not `CON PRN AUX NUL COM1-9 LPT1-9`; not matching the CR-staging pattern; valid UTF-8, non-empty; case-insensitive uniqueness.
- Images (`png jpg jpeg gif webp svg`) may be embedded inline, only from the spec's own `artifacts/`; other files are plain links.

## Working as an agent

- Spec referenced by ID → locate it via the tree first; never invent paths or content.
- Write OKF keys only (`x-speclan-`, prose-cased `type`, status pair); never move a CR file to finish it.
- Prefer the SPECLAN MCP tools (if configured) to read, list and create specs: they allocate IDs and write valid frontmatter. Direct file edits are fine where the edit modes allow them.
- Locked spec body → CR (see Change Requests), never a direct edit.
- Keep spec (WHAT, under `speclan/`) and implementation (HOW, elsewhere) apart: code changes go to code, spec refinements to specs or CRs.
- In doubt about format or status semantics, re-read this file instead of guessing.
