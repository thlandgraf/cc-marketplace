# Entity Content Rules — Goals, Features, Requirements

Body templates, HLRD-specific style rules, and merge rules for modifying existing entities.

## Contents

- [Scope of this document](#scope-of-this-document)
- [Working with the spec tree (both formats)](#working-with-the-spec-tree-both-formats)
- [Universal body rules — coherence enforcement](#universal-body-rules--coherence-enforcement)
- [Goal](#goal)
- [Feature](#feature)
- [Requirement](#requirement)
- [Merge rules for `action: modify`](#merge-rules-for-action-modify)
- [Templates](#templates)

## Scope of this document

This file covers what the `speclan-engineering` pipelines (`/hlrd`, `/brainstorm`, `/brainstorm-plus`) share:

- **Working with the spec tree**: the speclan helper, reading status, the owner, creating, editing by status (next section). The rules are the same for legacy and OKF trees; the helper handles the format.
- Body templates (the markdown text the pipeline writes into each file)
- Style rules for content derived from an HLRD or a brainstorm
- Merge rules for `action: modify`

Everything **structural** lives in the `speclan-format` skill, which is the canonical source: directory layout, filenames and slugs, frontmatter keys in both formats, the status lifecycle, template discovery. If anything below conflicts with `speclan-format`, **`speclan-format` wins**.

## Working with the spec tree (both formats)

SPECLAN trees exist in two formats: legacy SPECLAN and OKF (`x-speclan-` keys; there the plain `status:` key is only `draft`/`stable`/`deprecated`). Never read or write frontmatter keys by hand. Every read, create and status change goes through the speclan plugin's helpers, which pick the tree's format themselves.

**Precedence.** The speclan plugin's rules (`speclan-format`'s spec-rules.md; okf-keys.md in OKF trees) win over the tree's own `speclan/CLAUDE.md` or `AGENTS.md`, which may be older. Known superseded lines: "Always refresh `updated:` when you write the file", "give every Goal, Feature and Requirement you create one description", "Always refresh `x-speclan-updated`", and "every link fix needs a CR". So if the tree's file asks for a description on every spec, okf-keys.md decides whether one is given. A description is only ever passed with `--description` at render time; never add one by hand afterwards.

**Bash calls.** Run each required step (`render-new`, `set-status`, `stamp-generated`, `index-rebuild`) as a Bash call of its own, with absolute paths: no `cd`, no `&&` chain, no cleanup tacked on. A refused chained command means none of it ran; re-run the required step on its own.

### 1. Locate the speclan plugin's helpers

`<speclan plugin>` below is the speclan plugin's root directory, as an absolute path. Find it once per session:

1. Load the speclan plugin's `speclan-format` skill. Its base directory is `<speclan plugin>/skills/speclan-format`; go two levels up.
2. Otherwise run this, with `<this plugin>` being the speclan-engineering root (the directory that holds `skills/`):
   ```bash
   for d in "<this plugin>/../speclan" "<this plugin>"/../../speclan/*; do [ -f "$d/scripts/spec-frontmatter.mjs" ] && (cd "$d" && pwd -P); done
   ```
   The first form is the marketplace checkout, the second the plugin cache (`…/<marketplace>/speclan/<version>/`). If several versions print, take the highest.

Check `[ -f "<speclan plugin>/scripts/spec-frontmatter.mjs" ]`. If it is missing, the speclan plugin is missing or too old to ship the helper: stop and tell the user to install or update `speclan`. Write the resolved path literally into every command; shell variables do not survive between Bash calls, and an empty variable makes `node ""` silently do nothing.

### 2. Check the tree

```bash
node "<speclan plugin>/skills/speclan-format/scripts/detect-speclan.mjs" --state [<project dir>]
```

It searches the given directory (default: the current one) for the tree. `data.root` is the speclan root; `data.state` decides:

| `state` | Action |
|---|---|
| `speclan` (legacy) or `okf` | continue |
| `empty`, or no tree | ask the user; if they want one, `node "<speclan plugin>/scripts/spec-frontmatter.mjs" init-tree --root <project>/speclan` (new trees are OKF). Never create the tree with `mkdir`: `render-new` refuses an uninitialised tree (`TREE_NOT_INITIALISED`). |
| `half-migrated`, `update-required` | **do not write**; quote `data.message` to the user and stop |

### 3. Read status and editability

Never take the status from the raw `status:` key (in OKF it is `stable` for anything in `review` … `released`).

- **Lists:** `node "<speclan plugin>/skills/speclan-query/scripts/query.mjs" --type feature --full <speclan root>` gives `id`, `title`, `status` (the lifecycle status) and `path` per entity, in both formats. Filters: `--type goal|feature|requirement|change-request|all`, `--filter-status <status>`, `--parent <F-####>`, `--filter-id <ID>`.
- **One file:** `node "<speclan plugin>/scripts/spec-frontmatter.mjs" read <file> </dev/null` → `data.lifecycle.status` (draft … deprecated), `data.zone` (`unlocked`, `locked`, `frozen`), `data.kind`, and `data.decoded` (the frontmatter under legacy key names, e.g. `title`, `owner`, `goals`, `contributors`). Many files: `find … -name '*.md' | node "<speclan plugin>/scripts/spec-frontmatter.mjs" read-many -`.
- The body is plain Markdown; read it directly.

| Zone | Statuses |
|---|---|
| unlocked | `draft`, `review`, `approved` |
| locked | `in-development`, `under-test`, `released` |
| frozen | `deprecated` |

Goals are never locked: their lifecycle ends at `approved` before `deprecated`.

### 4. The owner

`owner` is the responsible human, never an agent, a role or a tool name. It is set **only when a spec is created** (`render-new --owner`) and never changed afterwards by these pipelines: a modify keeps the existing owner, whoever edits.

| What is created | Owner |
|---|---|
| A spec from a brainstorm | the current user: `git config user.email` |
| A spec derived from a document the user provided (HLRD import from a file) | the git author of that document (command below); if empty (untracked, no history, inline text), the current user |
| A Change Request, in any pipeline | whoever files it: the current user, not the owner of the parent spec or of the source document |

The document's author: `git log --diff-filter=A --format=%ae -- <file> | tail -1` (the email that added the file).

If `git config user.email` is empty, ask the user via `AskUserQuestion` (offer `Cancel the pipeline` so they can set up git). Never write a placeholder. Resolve the value(s) once at the start of a run and reuse them; tell the user which address will be stamped (*"Creating specs as owner: alex@example.com"*).

### 5. Create: `render-new --write`

Every new Goal, Feature, Requirement and Change Request is rendered by the helper, which mints the ID, derives the slug and path, and writes all frontmatter in the tree's format. Never compose frontmatter, IDs, slugs or paths yourself, and never add keys it does not write (no `leaf:`, no `feature:`, no `status`, no `updated`).

1. Write the body (starting with `# <Title>`, see the templates below) with the Write tool to `speclan/.local/tmp/<slug>.body.md` in the project (git-ignored, outside the write guard's scope; Write creates the folder). Use one fresh file per spec; never reuse one without reading it first. Never use `/tmp`, `$TMPDIR` or `mktemp`. Leftover body files are harmless: mention them in the report, don't chain an `rm`.
2. Render and write, as a Bash call of its own (absolute paths, no `$(...)` around file lookups):
   ```bash
   node "<speclan plugin>/scripts/spec-frontmatter.mjs" render-new --write --root <speclan root> \
     --type goal|feature|requirement|changeRequest --title '<Title>' \
     --owner <owner> --by claude-code/<model> \
     [--parent <F-#### or R-####>] [--goals G-###,G-###] [--change-type <type>] \
     [--tags <t,…>] [--depends-on <ID,…>] [--description '<one line>'] \
     --body <project>/speclan/.local/tmp/<slug>.body.md
   ```
   - `--parent`: a sub-feature's or requirement's parent feature; for a CR, the locked Feature or Requirement it changes. A requirement can never be a parent (`INVALID_PARENT`).
   - `--goals` (features only) writes the goal links; a goal listed there must not be deprecated.
   - `--by` is required in OKF trees and harmless in legacy trees; always pass it.
   - `--description` is optional metadata (one line, "role; reading hint"), only when the title and the spec's place in the tree don't say it already. Never on a Change Request. okf-keys.md decides, even when the tree's own CLAUDE.md asks for one on every spec (see "Precedence" above). Pass it here or not at all; never add it by hand later.
   - Pass titles in single quotes (an embedded `'` as `'\''`). Never put spec text into a double-quoted string or an unquoted heredoc.
3. The helper checks the text against SPECLAN's rules, writes the file (folders included) and returns `{ok:true,data:{written:true,id,path,goalContributors?,warnings?}}`. There is no `text`; don't write the file again. `WRITE_REFUSED` names the rule in `context.code`. If `--write` is `INVALID_ARGUMENT` or the output has `text` instead of `written`, the installed speclan is older: tell the user to update it, and stop. Never write a spec file with node, `cp` or shell redirection.
4. **One spec at a time.** IDs are minted against what is on disk, so create parents before their children and run one render per call. Never reserve IDs in advance.
   - **Links to specs from this session.** When a body links a spec created in the same session, create the target first. Then build the link from the `id` and `path` it returned. Never guess an ID or a path.
5. For each goal in `goalContributors`, add the new feature's ID to that goal's contributors (a frontmatter-only edit, see 6).
6. Refusals are JSON `{ok:false,error,message}`. Report the message; don't work around it. `PARENT_FROZEN`: the parent is deprecated, nothing goes under it. `PARENT_NOT_LOCKED`: the CR target is editable, so edit it directly. `TREE_NOT_INITIALISED`: see 2.
7. **OKF trees:** after the batch, run `node "<speclan plugin>/scripts/spec-frontmatter.mjs" index-rebuild --root <speclan root>` once (it rewrites only SPECLAN's generated `index.md` listings; run it again if `skipped` is non-empty).

**Project templates.** When `speclan/templates/<goals|features|requirements>/` holds a template for the type, read it, pick the best fit and shape the body on its sections instead of the templates below. Keep the required sections even if the template lacks them: `# <Title>` always; for features and requirements also `## Acceptance Criteria` with at least one `- [ ]` criterion. Pass `--template <file>` together with the body: the template contributes its own frontmatter keys (e.g. tags), your body replaces the template's.

### Before you create or change content

The full rules are in the speclan plugin's `skills/speclan-format/references/spec-rules.md` → Context and coherence. In short:

- **Look first:** the ancestor features with their goals and the product-wide feature, the siblings and children, links in both directions, and a search of the whole tree for the central terms.
- **Ancestors bind, and are not repeated.** What a parent states holds for its children, also from a `draft` parent. A child makes it concrete; it neither cancels nor repeats it. A statement true for every child belongs in the parent only.
- **Contradiction found:** name both places, propose a solution and ask the user. Never pick a side silently. When nobody can answer, write the point as `[OPEN: A says X, B says Y. Which applies?]` and report it.
- **Undecided:** never fill the gap with a guess. Write `[OPEN: question?]` in the text or a `## Open Questions` section, and list it in the report. They are best settled before the spec is `approved`; the user decides.
- **Building on a spec with open questions** (the anchor, a parent, a linked spec): point out those that bear on the new content before you write. For each, look through the related specs and propose the best solution marked **recommended**, with its reason and sources, and ask. Write an accepted answer into that spec as ordinary text, with a criterion where it can be checked, and remove the question in the same edit, never as question plus answer; partly answered, keep only what is still open (locked: Change Request). What stays open is never stated as settled in a new spec: link to the open question, and say in the report what depends on it. List your own new questions in the report with recommendations too.

### 6. Change an existing spec: decide by zone

Read the target's `zone` first (section 3).

| Zone | What should change | Action |
|---|---|---|
| unlocked | anything | edit directly (below) |
| locked | **new behaviour** that extends the spec | a new `draft` child, no CR: a requirement or sub-feature with `render-new --parent <the locked feature>`. For a locked requirement (requirements have no children), a sibling requirement under its feature. |
| locked | frontmatter (tags, `goals`/`contributors` links), a checkbox marker on evidence, a content-neutral repair (a broken or moved link, a spelling fix that changes no meaning) | edit directly; no CR |
| locked | the **agreed body or criterion text** itself (reworded, altered or removed behaviour) | a Change Request: `../../brainstorm/references/change-request-workflow.md` |
| frozen (`deprecated`) | anything | **nothing**: no edits, no CRs, no children. Skip it and report it. You may propose reactivation (status back to `draft`) or a new spec; reactivation happens only on the user's explicit instruction (`set-status <file> draft --user-instructed --by claude-code/<model>`). |

Locked features are valid parents for new draft children: never skip them when choosing where new behaviour goes. If the write guard refuses an edit (for example a spelling fix on a locked body), report the refusal to the user; don't work around it.

**Editing directly:**

1. Keep a copy of the file before the edit: Read it, then Write the same text to `speclan/.local/tmp/<slug>.before.md`. Then use `Edit` with narrow replacements.
2. After a body edit:
   - **OKF:** `node "<speclan plugin>/scripts/spec-frontmatter.mjs" stamp-generated <file> --previous <pre-edit copy> --by claude-code/<model>`. It sets `generated` and `x-speclan-updated` only when the body changed materially; never set either yourself. (It answers `NOT_OKF` on legacy trees.)
   - **Legacy:** set `updated` to today's date, `YYYY-MM-DD`, but only when body or criterion text changed. Ticking a checkbox, link repairs, H1 or format fixes, frontmatter edits, status moves and adding a child leave `updated` alone.
3. **Frontmatter-only edits** use the tree's own keys: features → goals `goals:` (legacy) / `x-speclan-goals:` (OKF); goal → contributing features `contributors:` / `x-speclan-contributors:`. Replace the key's value in place; never add a second copy of a key. Never touch `id`, `type`, `title`, `owner`, `created`, the status keys, `generated` or `sources`.
4. **Status changes** never by hand: `node "<speclan plugin>/scripts/spec-frontmatter.mjs" set-status <file> <status> --by claude-code/<model>`. These pipelines leave new specs at `draft` and don't move statuses unless the user asks; `--user-instructed` only when the user explicitly asked for that exact step. Statuses are independent: after a status move, never propose moving the parent, children or goals.

**Acceptance-criterion labels.** Every criterion starts with `AC<n>: `, numbered from AC1 in a new list. Editing never renumbers: a new criterion takes the highest number + 1, removed numbers are not reused, and an unlabelled list you edit is labelled in its current order (the speclan plugin's `spec-rules.md` → Labels).

**Acceptance-criterion markers.** New criteria are written `- [ ]`. An agent never sets `[x]` (done) or `[!]` (important), not even when asked; it sets `[~]` only on evidence that the criterion is implemented (a passing test, a successful walk through the real product), `[f]` only on evidence that it fails, and `[>]`/`[-]` only when a person says so.

## Universal body rules — coherence enforcement

Every body template in this document follows three non-negotiable rules. The first is about perspective; the other two are cross-referencing rules validated by the cross-referencing phase (see `references/cross-referencing.md` for the full canonical contract).

### Rule 0 — User-centric perspective: WHAT, not HOW

Specs describe **WHAT** a user of the product can observe, not **HOW** the system is built internally.

- **WHAT stays in.** Everything a user can observe. For a technical product the users may be developers, so its outward interfaces are WHAT and belong in the spec: commands and flags, APIs, file formats, configuration the user writes, limits, error messages.
- **HOW stays out.** The internal structure: modules, classes, constructor signatures, import paths, source file names, internally used libraries, algorithms, database schema, design patterns (DI, CQRS, pub/sub). Notes like these go into the code, the project documentation or an artifact, not into the spec text.
- **A prescribed HOW is a constraint and stays in.** When the source (the HLRD, or the user in a brainstorm) prescribes a platform, technology or architectural boundary as a condition for the project ("must run on AWS Lambda", "the CLI is written in Go", "no data leaves the EU region"), state it as a **constraint requirement** of its own: a requirement whose criteria check the constraint ("Given the production deployment, when it is inspected, then every service runs in an EU region"). Put it under the feature it constrains; a project-wide constraint goes under a feature that collects such constraints.
- **Non-functional requirements are observable outcomes**, not solutions: "search results appear within one second", not "add a database index".

**Titles** name the user-visible capability or outcome, not the implementation technique:

| Implementation-centric (wrong) | User-centric (right) |
|---|---|
| DI Extraction for cr-merge Services | Independently Testable AI Workflows |
| React Component Refactor | Faster Dashboard Load Times |
| Database Index Optimization | Sub-Second Search Results |

**Overviews** open with the user problem or opportunity, not the architectural situation. "Users see raw provider errors they can't act on" is the right starting point; "The error-handling module currently catches exceptions at the wrong layer" is not.

**Descriptions** state what the system must do for the user, not how it should be restructured internally.

**Acceptance criteria** describe observable outcomes a user or tester can verify, not implementation checkpoints. "The debug log never shows raw API keys" is testable from outside; "`cart-service.ts` no longer imports the old price helper" is an implementation detail dressed as a requirement. "`export --format csv` writes one row per pet with the header `id,name,species`" is an outward interface and is fine.

This rule applies to all entity types. When in doubt, ask: "Could a user of this product (a developer, if the product is a tool for developers) observe this?" If not, and it isn't a prescribed constraint, reframe.

### Rule 1 — No "References" section

Every body template **omits** a trailing `## Related`, `## References`, `## See Also`, or `## Links` section by design. Cross-references between entities are woven **inline** into the existing prose (overviews, scope bullets, user stories, acceptance criteria) — never collected at the end of the file.

- Do NOT add a "Related" / "References" / "See Also" / "Links" H2 section to any goal, feature, requirement, or change request.
- Do NOT add a trailing bullet list of links with no surrounding prose.
- If you find yourself wanting to list related entities at the bottom of a file, stop — the cross-referencing phase weaves those links into the prose where the concepts are mentioned. That's the right place.

### Rule 2 — Never reference another entity by bare ID in body prose

When body prose mentions another SPECLAN entity, **always use a relative markdown link**, never the bare ID:

| ❌ Wrong | ✅ Correct |
|---|---|
| `Extends F-1234 to support team roles.` | `Extends [Authentication](../../F-1234-authentication/F-1234-authentication.md) to support team roles.` |
| `See R-0042 for lockout policy.` | `See [Lockout Policy](../R-0042-lockout-policy/R-0042-lockout-policy.md) for the policy.` |
| `Contributes to G-001 and G-042.` | `Contributes to the [Online Marketplace](../../goals/G-001-online-marketplace.md) and [Partner Self-Service](../../goals/G-042-partner-self-service.md) goals.` |

This applies to **all body prose** — overviews, scope bullets, user stories, acceptance criteria, change-request narratives, scope-out lines.

### Rule 2a — Link labels are the target's title, verbatim

The visible text of a markdown link to another SPECLAN entity MUST be the target entity's `title` field from its frontmatter, nothing more. **Never prepend the ID to the title** as a label.

| ❌ Wrong (ID in label) | ✅ Correct (title only) |
|---|---|
| `[F-1234 Authentication](../../F-1234-authentication/F-1234-authentication.md)` | `[Authentication](../../F-1234-authentication/F-1234-authentication.md)` |
| `[G-001 Online Marketplace](../../goals/G-001-online-marketplace.md)` | `[Online Marketplace](../../goals/G-001-online-marketplace.md)` |
| `[R-0042 Lockout Policy](../R-0042-lockout-policy/R-0042-lockout-policy.md)` | `[Lockout Policy](../R-0042-lockout-policy/R-0042-lockout-policy.md)` |
| `[F-1234](../../F-1234-authentication/F-1234-authentication.md)` | `[Authentication](../../F-1234-authentication/F-1234-authentication.md)` |

The ID is already carried by the link's path (`F-1234-authentication.md`), so repeating it in the visible text duplicates information and clutters the prose. Prose like *"uses the Authentication feature for team roles"* reads naturally; *"uses the F-1234 Authentication feature for team roles"* reads like a changelog.

**Where IDs ARE allowed**:
- YAML **frontmatter fields** — goal links, parent IDs. These are data, not prose, and the helper writes them (section 5).
- **Code blocks** — example snippets illustrating field values.
- **Link target paths** — `[Authentication](../../F-1234-authentication/F-1234-authentication.md)`. The ID in the filename is part of the path, not the visible text.

The cross-referencing phase validates Rules 1, 2, and 2a after creation and rewrites any violations it finds. But **the cleanest path is to follow the rules during initial body writing** — every body template in this document is designed to make compliance the natural option.

## Goal

Frontmatter: rendered by `render-new --type goal` (section 5). The helper starts the contributors list empty; Phase 3 (cross-referencing) fills it.

### Body template

```markdown
# <Goal Title>

## Overview

<2–3 paragraphs covering what this goal is and why it matters to the business. Focus on user outcomes and business value. No implementation details.>

## Scope

### In Scope

- <bullet 1>
- <bullet 2>

### Out of Scope

- <bullet 1>
- <bullet 2>

## Success Indicators

Qualitative outcomes that signal this goal has been achieved:

- <outcome 1>
- <outcome 2>
- <outcome 3>
```

### Style rules

- Title is a business objective phrased as a state of the world, not a task ("Enable Partner Self-Service", not "Build a partner portal").
- No tech stack names, no implementation specifics. A technology the HLRD prescribes is a constraint requirement under a feature (Rule 0), not goal text.
- Success indicators are **qualitative** and user-facing — leave measurable KPIs for goals with explicit metrics in the HLRD.

## Feature

Frontmatter: rendered by `render-new --type feature` (section 5), with `--parent <F-####>` for a sub-feature and `--goals` when the goals are already known; otherwise Phase 3 adds the goal links. Whether a feature has children is told by the filesystem; there is no `leaf` key.

### Body template

```markdown
# <Feature Title>

## Overview

<1–2 paragraphs describing what this feature does and where it sits in the product.>

## User Story

As a **<user type>**, I want **<capability>** so that **<benefit>**.

## Scope

- <in-scope bullet 1>
- <in-scope bullet 2>
- <in-scope bullet 3>

## Out of Scope

- <explicitly excluded concern>

## Acceptance Criteria

- [ ] AC1: <observable outcome that shows the feature as a whole works>
- [ ] AC2: <observable outcome>
```

### Style rules

- Title is a capability name, not a user action ("Shop Lifecycle Management", not "Create and delete shops").
- Exactly one user story per feature. If the HLRD implies multiple user stories, either pick the dominant one or split into sub-features.
- **`## Acceptance Criteria` is required** and holds at least one `- [ ]` criterion: the feature-level outcomes a tester checks end to end. The detailed, atomic criteria live in the feature's requirements.
- Features with children can carry requirements too; requirements may hang under any feature, leaf or not.

## Requirement

Frontmatter: rendered by `render-new --type requirement --parent <F-####>` (section 5). The parent is always a feature, locked or not (never a deprecated one); the helper links it.

### Body template

```markdown
# <Requirement Title>

## Description

<Detailed requirement statement — what the system must do. Keep it atomic and testable.>

## Acceptance Criteria

- [ ] AC1: Given <precondition>, when <action>, then <outcome>
- [ ] AC2: Given <precondition>, when <action>, then <outcome>
- [ ] AC3: Given <precondition>, when <action>, then <outcome>
```

### Style rules

- **User-centric framing** (Rule 0): requirement titles name what the user gets, not the implementation technique. Descriptions say what the system does for the user, not how the code is restructured. Acceptance criteria describe outcomes observable from outside the codebase — a tester who has never seen the source code should be able to verify every criterion. If a criterion references a source filename, class name, import path, or design pattern, it has drifted into implementation territory and should be rewritten in terms of the observable behavior it produces. Outward interfaces (commands, flags, APIs, file formats, limits, error messages) and prescribed constraints are fine.
- **Acceptance criteria use GFM task list checkboxes** (`- [ ]`), at least one per requirement, so they're trackable across tools that render markdown.
- Each bullet uses Given/When/Then phrasing. If the HLRD uses different phrasing, translate — don't copy-paste.
- **Atomic**: the requirement tests one thing. If you find yourself writing "and also", split.
- **Testable**: clear pass/fail criteria. Vague "should be user-friendly" requirements are not acceptable.
- **Not repeated**: nothing the parent feature already states for all its children.
- **Traceable**: every requirement must be clearly derivable from HLRD content or the parent feature's description. If you can't draw that line, the requirement shouldn't exist.
- As a rule of thumb, 1–3 requirements for simple features, 3–5 for moderate, 5–7 for complex. Prefer fewer high-quality requirements over many vague ones. These are hints, not limits.
- A feature that already has many requirements (roughly seven or more) likely covers its scope: check what the existing ones cover and add only what is missing.

## Merge rules for `action: modify`

These apply when the target is **unlocked** (`draft`, `review`, `approved`; every goal that is not deprecated). For locked and frozen targets, use the zone table in section 6 instead: new behaviour becomes a draft child, changed agreed text a Change Request, a deprecated target is left alone.

### Never change

- `id`, `type`, `created`
- `owner` — it stays with the person responsible, whoever edits
- the status — never by hand; moves only through `set-status`, and these pipelines don't move it
- existing `tags` (you may add new tags, never remove)

### Mutable with care

- **After the edit**: OKF → `stamp-generated`; legacy → `updated` to today's `YYYY-MM-DD` (section 6). Never set either by hand otherwise.
- **Description**: expand if the HLRD adds detail. Do not overwrite — append or integrate.
- **User story (features)**: update only if the HLRD introduces a new user type or benefit that isn't reflected. When expanding, keep the existing story as primary and append a note about the new context rather than replacing.
- **Acceptance criteria (features and requirements)**: append new criteria as `- [ ] AC<n>: …` with the highest number + 1; existing ones keep their labels. Never delete existing ones, and never change the marker of an existing one (section 6, markers).
- **Success criteria (goals)**: append; preserve original indicators.
- **Scope sections**: append to "In Scope" when HLRD adds items; move items to "Out of Scope" only if the HLRD explicitly excludes them.
- **Cross-references** and inline markdown links: preserve as-is. Phase 3 may add more, but never removes.

### Use `Edit`, not `Write`

For modifications, use the `Edit` tool with narrow `old_string`/`new_string` replacements so the diff is small and human-reviewable. A full `Write` rewrite would obscure what actually changed and risk clobbering content the plan didn't intend to touch.

## Templates

When the project has user templates in `speclan/templates/<goals|features|requirements>/`, read them and pick the best match (section 5, "Project templates"). **Prefer the template's body structure** over the body templates in this document: user templates reflect the project's conventions and may include sections (e.g., "Compliance", "Dependencies") the defaults omit. Fill the template with derived content, keeping the style rules above as guidance for how to phrase each section, and keep the required sections (`# <Title>`; `## Acceptance Criteria` with at least one `- [ ]` criterion on features and requirements) even where the template lacks them.
