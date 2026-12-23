# Writing Converted Specs (from-speckit, from-bmad), both tree formats

The converters decide *what* to create (mapping, titles, bodies, grouping). This file is *how* every file is written. It is the same for legacy and OKF trees: the SPECLAN frontmatter helper picks the tree's format itself. Never compose frontmatter, IDs or slugs by hand.

The helper lives at `<plugin root>/scripts/spec-frontmatter.mjs`. `<plugin root>` is the directory two levels above the `speclan-format` skill directory; write it out in every command.

**Shell variables do not survive between Bash calls.** Resolve the values once, each lookup in a Bash call of its own, then write them literally into every later command (absolute paths, no `$(...)`, no `cd`, no `&&` chain):
- the helper: `<plugin root>/scripts/spec-frontmatter.mjs`; the speclan root: from `detect-speclan.mjs --state`; `--by`: `claude-code/<model>`.
- the owner: `git log --diff-filter=A --format=%ae -- <source document> | tail -1`, the git author who added the source. If empty (untracked, no history), `git config user.email`. If both are empty, ask the user; never use a placeholder or an agent.

**Body text and titles.** Write each body with the Write tool to `<speclan root>/.local/tmp/<slug>.body.md` (Write creates the folder; one fresh file per spec) and pass that path with `--body`. Never `/tmp`, `$TMPDIR` or `mktemp`. Leftover body files are harmless (the write guard and the tree checker skip `.local/`); mention them, don't chain an `rm`. Never put imported or spec text into a double-quoted shell string or a heredoc: backticks and `$(...)` in speckit or BMAD text would run. Pass titles in single quotes, with an embedded `'` written as `'\''`.

**New specs are written by `render-new --write`, existing ones changed with Edit or Write**, never with node, `cp` or shell redirection; both ways run SPECLAN's write check. One required step (render-new, set-status, stamp-generated, index-rebuild) per Bash call; a refused chained command ran none of its parts.

## 1. Check the tree

`detect-speclan.mjs --state`: `speclan` (legacy) or `okf` → continue; `half-migrated` / `update-required` → stop and quote `data.message`; no tree → ask, then `node "<plugin root>/scripts/spec-frontmatter.mjs" init-tree --root ./speclan` (new trees are OKF).

## 2. Create each entity: render-new --write

```bash
node /abs/plugin/scripts/spec-frontmatter.mjs render-new --write --root /abs/project/speclan --type feature|requirement|goal \
  --title '<Title>' --owner 'owner@example.com' --by 'claude-code/<model>' \
  [--parent <F-#### parent feature, for child features and requirements>] \
  [--goals G-###,…] [--tags phase-1,priority-p1] [--depends-on F-####,…] [--template <file>] \
  --source '<source id>=<resource>[=<title>]' --body /abs/project/speclan/.local/tmp/<slug>.body.md
```

- The body starts with `# <Title>`; the converter defines the sections. Every feature and requirement body ends with `## Acceptance Criteria` holding at least one criterion, each labelled in list order: `- [ ] AC1: …` (`spec-rules.md` → Body, Labels). A source's own identifiers (FR-001, AC numbers) are not copied into the labels: taken from the source where it has criteria, derived from the source's statement where it has none; a parent feature states its success criteria there.
- **Project templates:** before writing bodies, look in `speclan/templates/goals/`, `features/`, `requirements/`. When one fits the entity, write the body in the template's sections (the required sections stay); pass `--template <file>` together with the body (it adds the template's own frontmatter keys, e.g. tags; your body replaces the template's).
- **Slug:** the helper derives it, transliterating and dropping leading filler; omit `--slug`. Pass it only when the derived slug reads wrong, e.g. a title with an apostrophe (`owner-s-dashboard` → `--slug owners-dashboard`, apostrophes dropped) or a lone generic word; at most 20 characters (`layout.md` → Slugs).
- The helper checks and writes the file (folders included) and returns `{ok:true,data:{written:true,id,path,goalContributors?,warnings?}}`; there is no `text`, so don't write the file again. The ID, slug, directory layout (self-named directories, `requirements/R-…/R-….md`) and all frontmatter come from the helper.
- Work top-down: parent features, then child features (`--parent`), then requirements (`--parent <child feature>`). A parent must exist before its children are rendered. IDs are minted collision-free against what is on disk, so render one spec at a time.
- `--description` is optional metadata (one line, "role; reading hint"); leave it out unless it says something the title and the place in the tree don't.

### Provenance (`--source`)

One `--source` per entity; the helper writes it in the tree's format.

| Tree | Source id | Written as |
|---|---|---|
| legacy | the converter's id verbatim: `speckit:001-checkout:FR-001`, `bmad:FR23`, … | `source: "<id>"` (the resource part is ignored) |
| okf | lowercase-hyphen, ≤ 64 characters: `speckit-001-fr-001`, `speckit-001-part-a`, `speckit-001`, `speckit-goal-<slug>`; `bmad-fr23`, `bmad-epic-3`, `bmad-story-3-2`, `bmad-goal-<slug>` | one `sources` entry `{id, resource, title}` |

Resource (OKF): `repo:<path from the repository root>` of the source document (e.g. `repo:specs/001-checkout/spec.md`, `repo:_bmad-output/planning-artifacts/prd.md`); for synthesized goals, the source directory (`repo:specs/`). No `..`, no absolute paths, no `=` in the resource. Pass the same `<id>=<resource>=<title>` in both formats except for the id spelling above.

### Context of the new specs

`spec-rules.md` → Context and coherence applies to every converted spec:

- **Say it once.** A statement that is true for every child goes into the parent feature only. Don't copy an ancestor's statement or criterion into a child, even when the source repeats it.
- **Undecided in the source** (a missing limit, an unanswered edge case, a clarification marker): write the question into the spec as `[OPEN: question?]` or under `## Open Questions`, and list it in the summary with a recommended answer, its reason and the specs it rests on. Never write your own answer into the spec as a rule.
- **Contradiction with an existing spec:** still create the spec, but don't state the contradicted point as settled. Write it as `[OPEN: The source says X, <link to the existing spec> says Y. Which applies?]`, and give both places and your proposal in the summary.
- An overlap without a contradiction is only reported.

## 3. Status: review

Converted specs are proposed for review, not drafts. After a level is written (all parent features, all requirements of one feature, …), move its files together: `node "<plugin root>/scripts/spec-frontmatter.mjs" set-status <file> <file> … review --by "claude-code/<model>"`. All of them move or none does. Never set any other status.

## 4. Links and tags (frontmatter-only edits)

Keys the helper doesn't set are added with a frontmatter-only Edit, using exactly these keys. `render-new` already writes some of them, often empty (`goals: []`, `tags: []`): replace that key's value in place, or add the key when it is absent (e.g. with `--template`), never add a second copy of a key (a duplicate key is invalid YAML; the write guard refuses it in OKF trees, and SPECLAN cannot read the file).

| Purpose | legacy key | OKF key |
|---|---|---|
| feature → goals (if not given with `--goals`) | `goals:` | `x-speclan-goals:` |
| goal → contributing features (`goalContributors` from render-new, or the features naming the goal) | `contributors:` | `x-speclan-contributors:` |
| tags on an existing spec (new ones: `--tags`) | `tags:` | `tags:` |
| dependency on an existing spec (new ones: `--depends-on`) | `depends-on:` | `depends-on:` |

Child lists (`requirements:`, `features:` / `x-speclan-requirements:`, `x-speclan-features:`): never start one; when the parent feature already has one, append the new child's ID. The filesystem says what a feature contains. Never change other keys by hand.

## 5. Re-import

Build the provenance index with one batch read:

```bash
find <speclan root> -name '*.md' -not -path '*/artifacts/*' -not -path '*/.local/*' | node "<plugin root>/scripts/spec-frontmatter.mjs" read-many -
```

The output is one flat JSON line per file (no `data` wrapper), then a closing `{"ok":true,"done":N}` line to skip. Don't keep it in a file: pipe read-many straight into the filter you need (`grep -c`, `node -e`), and run it again when a later step needs it (never redirect to `/tmp`). Per line: legacy → `decoded.source`; OKF → `decoded.sources[].id`. Status = `lifecycle.status`; editability = `zone` (`unlocked`, `locked`, `frozen`).

| zone | Action |
|---|---|
| not found | create (section 2) |
| `unlocked` | update in place (re-import only; a first import has nothing to keep or stamp): keep a copy of the old file in `<speclan root>/.local/tmp/`, edit the body (existing criteria keep their labels, new ones take the highest number + 1); OKF then `stamp-generated <file> --previous <copy> --by "claude-code/<model>"`, legacy set `updated` to today's date (`YYYY-MM-DD`) if the body text changed. Keep ID, status, owner, created. |
| `locked`, the source adds new behaviour only | a new draft child (sub-feature or requirement, `render-new --parent <ID>`); no CR |
| `locked`, the agreed text itself changed | a Change Request: `render-new --type changeRequest --parent <ID> --change-type enhancement --owner '<current git user email>' --by 'claude-code/<model>' --title 'Re-import update: …'`. The CR's owner is whoever files it (the current git user), not the source's author. Body: `# Title`, `## Change` with the updated content, `## Rationale`, `## Acceptance Criteria` with the new criteria and the replacing ones marked `(replaces "<old text>")` (`writing-guide.md` → Writing Change Requests). No `--description`, no `--source` on CRs. |
| `locked`, the source no longer has the entity | report it as an orphan; on the user's instruction, a deprecation CR (`render-new --type changeRequest --parent <ID> --change-type deprecation --title 'Retire <title>' --owner '<current git user email>' --by 'claude-code/<model>'`, `spec-rules.md` → Retire, never delete). Never delete |
| `locked`, only frontmatter (tags, links) changed | a frontmatter-only edit; no CR |
| `frozen` (deprecated) | skip, warn |

## 6. Finish

- OKF: `node "<plugin root>/scripts/spec-frontmatter.mjs" index-rebuild --root <speclan root>` once at the end, as its own command; check that it printed `"ok":true` and an empty `skipped`.
- `node "<plugin root>/skills/check-speclan-tree/scripts/check-tree.mjs" <speclan root>`; fix what it reports in the specs this conversion just wrote, and report anything else to the user.
- A refusal from the helper or the write guard is final: report it, don't work around it.
