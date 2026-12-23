# Change Request Workflow

How to file a Change Request (`CR-####`) when a brainstorm or HLRD session concludes that the **agreed text** of a **locked** Feature or Requirement (`in-development`, `under-test`, `released`) must change. The helper commands, the owner rules and the zone table are in `../../hlrd/references/entity-content.md` ("Working with the spec tree"); this file adds only what is specific to CRs.

## Contents

- [When this applies](#when-this-applies)
- [The golden rule](#the-golden-rule)
- [Placement](#placement)
- [Creating the CR: render-new --write](#creating-the-cr-render-new---write)
- [Body template](#body-template)
- [Linking](#linking)
- [Reporting to the user](#reporting-to-the-user)
- [Common mistakes](#common-mistakes)

## When this applies

A CR is needed only when the locked spec's own body or criterion text must change: a criterion is reworded, described behaviour is altered or removed, or the spec text was wrong. Everything else on a locked spec needs no CR:

| The session wants to… | Do this instead |
|---|---|
| add new behaviour that extends the locked spec | a new `draft` child (requirement or sub-feature) under the locked feature; for a locked requirement, a sibling requirement under its feature. This is the recommended way to record extensions. |
| change frontmatter (tags, goal links) | a direct frontmatter-only edit |
| tick or set a checkbox marker | a direct edit, and only per the marker rules (an agent never sets `[x]` or `[!]`) |
| fix a broken link or a typo that changes no meaning | a direct edit (content-neutral repair) |
| fix a defect in the code | nothing in the spec: the spec stays, the code is fixed |

No CRs on:

- **unlocked specs** (`draft`, `review`, `approved`): edit them directly (`render-new` refuses with `PARENT_NOT_LOCKED`);
- **Goals**: change them directly (goals are never locked);
- **deprecated specs**: they are frozen. No edits and no CRs. Report it; propose reactivation or a new spec, and reactivate only on the user's explicit instruction.

## The golden rule

**Never change the agreed body text of a locked spec directly** — not "just a bit", not to add a comment or a "see CR-####" note. That text changes only when a CR is merged. Frontmatter, checkbox markers, content-neutral repairs and new draft children are not changes to the agreed text and need no CR.

## Placement

CRs live in a `change-requests/` directory next to the spec they change, as flat files `CR-####-slug.md`: under the feature's directory for a feature, under the requirement's directory for a requirement. **You don't compute the path**: `render-new` returns it.

## Creating the CR: render-new --write

Never compose CR frontmatter or IDs by hand. Write the body (template below) with the Write tool to `speclan/.local/tmp/<slug>.body.md`, then run this as a Bash call of its own:

```bash
node "<speclan plugin>/scripts/spec-frontmatter.mjs" render-new --write --root <speclan root> --type changeRequest \
  --parent <locked F-#### or R-####> --change-type <type> --title '<title>' \
  --owner <filer> --by claude-code/<model> --body <project>/speclan/.local/tmp/<slug>.body.md
```

`<speclan plugin>` is resolved as described in `entity-content.md` section 1. The helper writes the file and returns `{ok:true,data:{written:true,id,path}}`; don't write it again.

**Notes:**

- **Owner:** whoever files the CR: the current user's `git config user.email` (ask if empty). Not the owner of the parent spec, and in an HLRD import not the source document's author.
- **Status:** new CRs are `draft` (render-new writes that). Approving is a separate human step; never move a CR's status yourself.
- **No `description` and no `changes` keys** on CRs, and no `--description`/`--source`: the body carries the change.
- **Refusals:** `PARENT_NOT_LOCKED` (the target is unlocked: edit it directly), `PARENT_FROZEN` (deprecated: no CR), `INVALID_PARENT` (a goal or other non-F/R target).
- **`--change-type`** describes the CR for readers; pick the narrowest match:
  - `enhancement` — new behaviour that **changes** the agreed behaviour. A pure extension is not a CR: it is a draft child.
  - `bugfix` — the spec text was wrong or contradictory and is corrected. A defect in the code is no reason for a CR.
  - `breaking` — breaks behaviour that was promised (use sparingly; flag it to the user explicitly).
  - `deprecation` — the CR retires its parent spec (the only way to retire a locked spec).
  - `documentation` — explanatory text changes, the promised behaviour does not (purely content-neutral repairs need no CR at all).
  - `artifact` — stages an artifact add or remove on a locked spec (SPECLAN's tools label the CRs they create for this; brainstorm rarely needs it).

## Body template

Required: `# <CR Title>`, a section describing the change, and `## Acceptance Criteria` with the new and replacing criteria as `- [ ]` items.

```markdown
# <CR Title>

## Summary

<2–3 sentences restating the change in plain language. This is the first thing a reviewer reads — make it count.>

## Rationale

<Why is this change needed? What does the current agreed text get wrong or no longer fit? Cite the brainstorm context if helpful.>

## Proposed Changes

<Bulleted list of concrete changes to the target's text. Use the target's vocabulary and section names, and name every existing criterion a new one replaces.>

- <change 1, e.g. Acceptance criterion "<old criterion text>" is replaced by the first criterion below>
- <change 2>

## Acceptance Criteria

- [ ] AC1: <replacing wording of an existing criterion>
- [ ] AC2: <new criterion>

## Impact

<What downstream specs or users does this affect? Any risk of regression?>

## Open Questions

<One list item per point the reviewer should decide. Leave the whole section out if there is none; best settled before the CR is approved.>
```

### Style rules

- **Don't repeat the target's content.** The CR describes *changes*, not the full new state. Reviewers read the CR alongside the locked target.
- **Be specific about what changes.** "Improve validation" is not a change — "Criterion 3 of the sale requirement: the minimum age for a sale rises from 8 to 10 weeks" is a change.
- **Acceptance criteria are the merge payload.** When the CR is merged, its criteria join the parent's list, replacing the ones "Proposed Changes" names. List every new or replacing criterion, as clean criterion text (its `AC<n>: ` label, numbered from AC1 within the CR, but no notes in the line, they would be merged with it); unchanged criteria stay out.
- **WHAT, not HOW.** The change is described from the user's perspective (`entity-content.md` Rule 0); implementation notes belong in the Rationale or Impact at most, and never become criteria.
- **Cite the brainstorm when helpful.** *"Discovered during brainstorm: sellers at pet expos frequently sell kittens below the new age limit."*
- **Never pre-approve.** A CR from these pipelines is always `draft`.

## Linking

The CR's parent link (`parentId`/`x-speclan-parent-id`) is written by the helper, and the `change-requests/` directory ties the CR to its target. No edit of the target is needed. If the target has a "Change Requests" section in its body, don't add the new CR there: that would change the body.

## Reporting to the user

After filing each CR, report in this format:

> **Change Request filed:** `CR-####` (`<changeType>`) against `<parentType> <parentId>` (`<parentId>` is `<status>`, locked) → `speclan/...../CR-####-slug.md`

Example:

> **Change Request filed:** `CR-0001` (`enhancement`) against `requirement R-0042` (`R-0042` is `released`, locked) → `speclan/features/F-5678-pet-sales/requirements/R-0042-age-check/change-requests/CR-0001-raise-minimum-sale.md`

This makes it obvious to the user that (a) the target wasn't touched, (b) a CR was created, and (c) the CR is in `draft` status awaiting review.

## Common mistakes

1. **Filing a CR for an extension.** New behaviour that leaves the agreed text intact is a draft child, not an `enhancement` CR.
2. **Adding a "see CR-####" note to the locked body.** That is a body change. The CR file's existence is enough.
3. **Writing CR frontmatter by hand.** New CRs come from `render-new` and start as `draft`; never set a status or add `description`/`changes`.
4. **A CR without `## Acceptance Criteria`.** Every CR lists its new and replacing criteria as `- [ ]` items.
5. **Filing multiple CRs for one logical change.** One CR with several "Proposed Changes" items; split only when the changes are independently reviewable.
6. **Passing the wrong parent.** `--parent` is the locked Feature or Requirement whose text changes; render-new derives the parent type from it.
7. **Filing against a deprecated spec.** Frozen: no CR. Report it instead.
