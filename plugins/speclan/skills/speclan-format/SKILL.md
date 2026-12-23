---
name: speclan-format
description: >-
  Rules and commands for reading and writing SPECLAN specification files in the
  speclan/ directory, in both on-disk formats (legacy SPECLAN and OKF): creating,
  editing, retiring and linking Goals, Features, Requirements and Change Requests,
  IDs, frontmatter, status lifecycle. Use for any read or write under speclan/,
  or when the user asks to "create a feature", "new requirement", "update a
  spec", "retire a spec", "file a change request" or "list requirements".
---

# SPECLAN Format

SPECLAN (Specification as a Living Language) keeps project specifications as interlinked Markdown files with YAML frontmatter: Goals (`G-###`) → Features (`F-####`, nested) → Requirements (`R-####`), plus Change Requests (`CR-####`) for locked specs. Apply these rules to every file operation under `speclan/`.

In the commands below, `<helper>` stands for `node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs"` and `<root>` for the absolute path of the spec root. Write both out in every command.

## Two Formats: Use the Rules of This Tree (CRITICAL)

Check the tree before creating or editing anything. This finds the root and prints its state:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/scripts/detect-speclan.mjs" --state
```

| `state` | What to do |
|---|---|
| `speclan` | Legacy format (`id`, `status`, `owner`, …). Follow `references/spec-rules.md`; every key is in `references/legacy-keys.md`. |
| `okf` | OKF format (`x-speclan-id`, `x-speclan-status`, …). Follow `references/spec-rules.md` and `references/okf-keys.md`; **`okf-keys.md` wins** over this file wherever they differ. Never write an unprefixed SPECLAN key. |
| `empty`, or no tree | Start one only when the user wants it: `<helper> init-tree --root <project>/speclan`. New trees are OKF. |
| `half-migrated` | **Do not write.** Tell the user to run "SPECLAN: Complete OKF Migration" in VS Code. |
| `update-required` | **Do not write.** The tree declares a newer format; the user must update the plugin. |

Directories, filenames, IDs, slugs and bodies are the same in both formats. Never mix the formats in one tree, and never convert a file or a tree yourself: migration is the extension's job ("SPECLAN: Migrate to OKF").

## Operating Rules (both formats, CRITICAL)

1. **Precedence.** This plugin's rules win over the tree's own `speclan/CLAUDE.md` / `AGENTS.md`, which may be older. Superseded lines you may meet there: "Always refresh `updated:` when you write the file", "give every Goal, Feature and Requirement you create one description", "Always refresh `x-speclan-updated`", "every link fix needs a CR".
2. **Never compose frontmatter, IDs, slugs, paths or statuses by hand.** The helper does it in the tree's format.
3. **New specs are written by `render-new --write`; existing specs are changed with Edit or Write.** Never write a spec with node, `cp`, `sed` or shell redirection. Both ways run SPECLAN's own write check.
4. **Body file.** Write each new body with the Write tool to a fresh `<root>/.local/tmp/<slug>.body.md` and pass it with `--body`. Never `/tmp`, `$TMPDIR` or `mktemp`, and never spec text inside a shell string or heredoc. Leftover body files are harmless: mention them, don't chain an `rm`.
5. **One step per Bash call** for render-new, set-status, stamp-generated, finalise-cr and index-rebuild: absolute paths, no `cd`, no `&&`, no `$(...)`, no shell variables (they don't survive between calls). A refused chained command ran none of its parts.
6. **A refusal is final.** The write guard (`BLOCKED (<CODE>): …`) and the helper (`{ok:false,error,message}`) name the rule. Tell the user what was refused and why; don't work around it with Bash or by changing keys.
7. **Spelling fixes are repairs, never CRs.** On a locked spec, fix a typo directly when only misspelt words are replaced, each at least 4 letters, at most 2 letter edits per word, no digits, no negation or modal word, punctuation and markup unchanged. The okf-keys line "In doubt → CR" never applies to such a fix.
8. **Statuses are independent.** After a status move never propose moving the parent, children or goals.
9. **`updated` changes only with body or criterion text.** It stays for adding a child, frontmatter-only edits, link repairs, H1, spelling or format fixes and status moves.
10. **Report only what you saw** (the diff, the helper output). Never claim side effects you did not observe.
11. **Look things up with Read, Grep and Glob**, also in the plugin's own files. In Bash: one plain command per call, no loops, no `find -exec`, no `..` in paths; pipe output straight into the filter you need.

## Context and Coherence (CRITICAL)

Details: `references/spec-rules.md` → Context and coherence.

- **Read a spec with its context:** all ancestor features, the goals on that path, the product-wide root feature if there is one, and the linked specs it depends on.
- **Ancestors bind.** What a feature states holds for everything beneath it, also from a `draft` parent. A child never cancels it, and never repeats it: say it once, at the highest place where it is fully true.
- **Before creating or changing content**, check the path, siblings, children, links in both directions, and search the tree for the central terms.
- **Contradiction:** name both places, propose a solution and wait for the user. Don't write or implement that point until then; never pick a side silently.
- **Undecided:** never guess. Write `[OPEN: question?]` in the text or a `## Open Questions` section.
- **Using a spec with open questions** (its own, or an ancestor's that bears on the task), to answer, write, test or implement: point them out first. For each, look through the related specs, propose the best solution as **recommended** with its reason and sources, and ask the user. It is no fact until accepted. Left open: say what in your result depends on it.
- **Answered question:** in one edit, state the answer as ordinary spec text where it belongs, with a criterion where it can be checked, and remove the marker or list item (with the last item, the `## Open Questions` heading too). Never question plus answer. Partly answered: keep only what is still open. Locked: CR.
- **Before a move to `approved`**, search the spec for both. If one is left, name the questions with your recommendations and ask once: answer them first, or approve anyway? The user decides; don't refuse. If the user already said to approve despite them, do it. Never approve such a spec on your own initiative.

## What May Change: the Zones

| Zone | Statuses | What may change |
|------|----------|-----------------|
| Unlocked | draft, review, approved | Everything, directly |
| Locked | in-development, under-test, released | **Directly:** frontmatter, checkbox markers, content-neutral repairs, new `draft` children. **Only by Change Request:** body or criterion text, and `type`, `title`, `created` |
| Frozen | deprecated | Nothing: no edits, no CRs, no children. Reactivation to `draft` only on the user's explicit instruction |

Lifecycle: `draft → review → approved → in-development → under-test → released → deprecated`. Goals stop at `approved` before `deprecated`, so they never lock. `id` never changes. On a locked Change Request, `parentId`, `parentType` and `changeType` are fixed too; if one is missing, report it.

Which way to go on a locked spec:
- **New behaviour** that extends it → a new `draft` child (requirement or sub-feature). No CR.
- **The agreed text must change** → a Change Request.
- **A typo, a broken link, an H1 that differs from `title`** → fix it directly.

**Acceptance criteria:** each one starts with a label, `- [ ] AC1: …`. Editing a list never renumbers: a new criterion takes the highest number + 1, removed numbers are not reused. Label an unlabelled list when you edit or implement its spec (allowed on locked specs). Only a CR merge or a fan-out renumbers, and only together with the references in code, tests and specs; if the code is not to be changed, cited numbers stay. **Markers:** new criteria are `- [ ]`. An agent sets `[~]` only on evidence (a passing test, a successful walk of the real product), never `[x]` or `[!]`, not even when asked. Details: `references/spec-rules.md`.

## Creating a Spec

1. **Context first:** the checks above. Then **templates:** look in `<root>/templates/<goals|features|requirements>/` and use the best fit: write the body in its sections and pass `--template <file>` too. CRs have no templates.
2. **Owner.** `git config user.email`, in a call of its own. A responsible human, never an agent; ask if it is empty.
3. **Body file** (Rule 4): `# <Title>` equal to the title, then the sections. Features, Requirements and CRs need `## Acceptance Criteria` with at least one `- [ ] AC1: …` criterion. Say WHAT a user can observe, not HOW it is built.
4. **Render and write:**
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" render-new --write --root <root> \
     --type goal|feature|requirement --title '<Title>' \
     --owner '<owner email>' --by 'claude-code/<model>' \
     [--parent F-####] [--goals G-###,…] [--tags a,b] [--depends-on F-####,…] [--template <file>] \
     --body <root>/.local/tmp/<slug>.body.md
   ```
   - It mints the ID, derives slug and path, creates the folders, checks the text and writes the file. The output has `written: true`, `id`, `path` and, for features with goals, `goalContributors`. There is no `text`; don't write the file again.
   - `--parent` is the parent feature of a sub-feature or requirement. Create parents before children, one spec at a time. To link a spec from the same session, create the target first and use the `path` it returned.
   - Titles go in single quotes, an embedded `'` as `'\''`.
   - Omit `--slug`, unless the derived one reads wrong (`references/layout.md` → Slugs). Omit `--description`, unless "role; reading hint" adds something that title and place don't say: one line, at most 120 characters, never on a CR, never added later.
   - `data.warnings`: `ACCEPTANCE_CRITERIA_MISSING` → fix the spec with Edit. `DEPENDS_ON_UNKNOWN` → check the ID.
5. **Link back.** Add a new feature's ID to each goal in `goalContributors` (`contributors:` / `x-speclan-contributors:`), a frontmatter-only edit. If the parent already keeps a child list (`requirements:`, `features:`, OKF with `x-speclan-`), append the ID; never start one. Nothing else on the parent changes.
6. **OKF trees:** after the batch, `<helper> index-rebuild --root <root>` once. Check `"ok":true`; run it again if `skipped` is not empty.

## Filing a Change Request

Only for the body or criterion text of a locked Feature or Requirement, or to retire one. Render it like a spec, with the current user as owner (whoever files it):

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" render-new --write --root <root> \
  --type changeRequest --parent <F-#### or R-####> --change-type enhancement|bugfix|breaking|deprecation|documentation|artifact \
  --title '<Change title>' --owner '<your git email>' --by 'claude-code/<model>' \
  --body <root>/.local/tmp/<slug>.body.md
```

```markdown
# <Change title>

## Change
<The parent's current statement and what replaces it. User-facing only.>

## Rationale
<Why; stays in the CR, not merged.>

## Acceptance Criteria
- [ ] AC1: <New criterion>
- [ ] AC2: <Replacing criterion> (replaces "<old criterion text, with its label>")
```

`PARENT_NOT_LOCKED`: the parent is editable, so edit it directly. **Merging or closing** a CR happens only on the user's explicit instruction, with `finalise-cr`, never by setting its status: read `references/helper-commands.md` → Finishing a Change Request first. That works in both formats. A merge the user made in the extension does not renumber criteria (same section).

## Updating a Spec

1. **Body edits.** Keep the text before the edit: Write it to `<root>/.local/tmp/<slug>.before.md`. Edit with narrow replacements. Then:
   - **OKF:** `<helper> stamp-generated <file> --previous <that copy> --by 'claude-code/<model>'`. It sets `generated` and `x-speclan-updated` only on a material change; never set either yourself.
   - **Legacy:** set `updated` to today (`YYYY-MM-DD`) if body or criterion text changed (Rule 9).
2. **Status.** (To `approved` with open questions left: see Context and Coherence.) `<helper> set-status <file>… <status> --by 'claude-code/<model>'`, one step at a time, for one or several files (all or none move). Add `--user-instructed` only when the user explicitly asked for this exact step: `released`, `deprecated`, or `deprecated → draft`. A release leaves unchecked criteria as they are.
3. **Goal links.** `Feature.goals` is authoritative. Add the goal to the feature, then the feature to the goal's `contributors`; when they disagree, correct the goal.
4. **Frontmatter-only edits** replace a key's value in place; never add a second copy of a key.

## Retiring a Spec

Never delete a spec or a CR, not even on request. **"Delete feature X" is not an instruction to deprecate**, not even for a draft: explain that specs are retired, propose the deprecation and wait for a yes. Removing the file is a manual step for the user.
- **Unlocked:** `set-status <file> deprecated --user-instructed`, with `--superseded-by <ID>` when another spec replaces it (same kind) and `--closed-reason rejected|cancelled|superseded|duplicate|obsolete` only if the user gave a reason ("we won't build it" is `cancelled`).
- **Locked:** a CR with `--change-type deprecation`, implemented by removing the code, then merged. See `references/spec-rules.md` → Retire, never delete.

## Reading Specifications

Never grep or parse frontmatter keys: they differ between the formats, and OKF's plain `status:` is only a derived `draft`/`stable`/`deprecated`.

- **Lists and filters:** `node "${CLAUDE_PLUGIN_ROOT}/skills/speclan-query/scripts/query.mjs" --type feature --filter-status approved --full <root>` (types goal, feature, requirement, change-request, all; also `--parent`, `--filter-id`).
- **One file:** `<helper> read <file> </dev/null` → `data.lifecycle.status`, `data.zone`, `data.kind`, `data.decoded` (legacy key names in both formats).
- **Many files:** `find <root> -name '*.md' -not -path '*/.local/*' | <helper> read-many -` → the same fields, one flat JSON line per file, then a closing `{"ok":true,"done":N}` line to skip.
- The body is plain Markdown in both formats; Read it directly.

A requirement's parent, and a sub-feature's, is its directory. All fields and zones: `references/helper-commands.md` → Reading.

## Layout

```
speclan/
├── goals/G-292-pet-retail.md
├── features/F-1049-pet-management/
│   ├── F-1049-pet-management.md             # file name = directory name
│   ├── requirements/R-2046-health-check/R-2046-health-check.md
│   ├── change-requests/CR-0731-add-export.md   # beside the entity it changes
│   └── F-1200-pet-health/F-1200-pet-health.md  # sub-feature
├── templates/<goals|features|requirements>/
└── artifacts/
```

The ID in the filename is the source of truth. IDs are random, not sequential; siblings are shown in ID order, which says nothing about priority. Slugs have at most 20 characters; leave existing longer ones alone. Links between specs are relative Markdown links to files that exist, never into source code.

## References

| File | Read it when |
|---|---|
| `references/spec-rules.md` | writing or changing any spec: body sections, criteria, links, artifacts, edit modes, retiring |
| `references/okf-keys.md` | the tree is OKF: the authoritative rules |
| `references/legacy-keys.md` | the tree is legacy: every frontmatter field |
| `references/helper-commands.md` | finishing a CR, starting a tree, refreshing its rule files, all output fields and error codes |
| `references/layout.md` | slugs, IDs, a full example file in each format |
| `references/writing-guide.md` | wording user stories, criteria and CRs |
| `references/converting.md` | importing from speckit or BMAD |
| `references/validation-rules.md` | checking files: ID patterns, nesting, field rules |

The helper and the write guard need Node.js 20 or later on the PATH. If the guard cannot run, Claude Code 2.1.295 and later refuses writes under `speclan/`; older versions let them through unchecked.
