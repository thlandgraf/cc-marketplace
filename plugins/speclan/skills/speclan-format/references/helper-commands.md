# Helper Commands

The commands of `<plugin root>/scripts/spec-frontmatter.mjs` that `SKILL.md` only names, with their output and errors. `<helper>` stands for `node "<plugin root>/scripts/spec-frontmatter.mjs"`; the plugin root is two levels above the `speclan-format` skill directory. `<helper> <command> --help` prints the usage.

## Contents

- [Output and errors](#output-and-errors)
- [Reading](#reading)
- [render-new](#render-new)
- [set-status](#set-status)
- [Finishing a Change Request (OKF)](#finishing-a-change-request-okf)
- [Starting a tree](#starting-a-tree)
- [Refreshing the tree's rule files](#refreshing-the-trees-rule-files)
- [Other checks](#other-checks)

## Output and errors

One JSON line: `{ok:true,data:{…}}` or `{ok:false,error,message,context?}`. A refusal names the rule; report the message. An unknown option is `INVALID_ARGUMENT`.

| Code | Meaning |
|---|---|
| `TREE_NOT_INITIALISED` | No tree yet: see Starting a tree |
| `PARENT_NOT_LOCKED` | CRs only go on locked specs; edit an unlocked spec directly |
| `PARENT_FROZEN` | The parent is deprecated; nothing goes under it |
| `INVALID_PARENT` | For example a requirement as a parent of anything but a CR |
| `GOAL_FROZEN` | `--goals` names a deprecated goal |
| `INVALID_OWNER` | The owner must be an e-mail address |
| `INVALID_SLUG` | Lowercase words joined by `-`, at most 20 characters |
| `WRITE_REFUSED` | `render-new --write` failed SPECLAN's write check; the rule is in `context.code` |
| `KIND_CHANGED` | The write would turn a spec into something else, e.g. `type: template` on a feature. Never retype a spec to get around a lock |
| `NOT_IN_SPEC_TREE` | `--root` is not the file's own spec root (`set-status`, `stamp-generated`, `finalise-cr`): leave `--root` out |
| `NOT_OKF` | The command exists for OKF trees only (`stamp-generated`, `index-rebuild`) |

## Reading

`read <file> </dev/null` puts the fields under `data`; `read-many -` takes paths on stdin and prints one flat line per file (`{path,ok,format,decoded,lifecycle,kind,zone,bodyOffset,…}`), then `{"ok":true,"done":N}` without `path`.

- `decoded`: the frontmatter under the **legacy key names** in both formats: `id`, `type`, `title`, `owner`, `created`, `updated`, `goals`, `contributors`, `parentId`, `parentType`, `changeType`, `depends-on`, `tags`, `source` (legacy) / `sources` (OKF), `description`. A requirement's `feature` exists in legacy trees only; the reliable parent is the directory.
- `lifecycle.status`: the lifecycle status in both formats.
- `zone`: `unlocked`, `locked`, `frozen`; also `finished-cr` (merged or closed, read-only), `unreadable` (counts as locked: only a frontmatter repair that restores a valid status, otherwise report it), `template`, `out-of-scope` (index.md, artifacts, `.local/`, other files).
- `kind`: `goal`, `feature`, `requirement`, `changeRequest`, `template`, `reserved`, `other`. Use it instead of `decoded.type`, which is the file's own spelling.
- `bodyOffset`: where the body starts, in bytes.

## render-new

Options beyond `SKILL.md`: `--source <id>=<resource>[=<title>]` (import provenance, see `converting.md`), `--id` (only to reuse a reserved ID), `--slug`.

- With `--write` it checks and writes the file and returns `written: true` without `text`. An existing path is refused. Without `--write` it writes nothing and returns `text` and `createDirectories`; then the text must be written to `path` unchanged with the Write tool.
- The body comes from `--body <file>`; an empty file is refused. Without `--body` it reads stdin, and an open stdin hangs.
- With `--template` the template adds its own frontmatter keys (for example tags); your body replaces the template's body.
- Warnings: `ACCEPTANCE_CRITERIA_MISSING`, `DEPENDS_ON_UNKNOWN`, `DESCRIPTION_LONG` (over 120 characters).

## set-status

`<helper> set-status <file>… <status> --by 'claude-code/<model>' [--user-instructed] [--superseded-by <ID>] [--closed-reason <reason>] [--dry-run]`

It writes the status pair and one history entry (OKF) or `status` (legacy) and enforces the move rules.

- Several files, one target: every move is checked first. One refusal gives `BATCH_REFUSED` (`context.refused[]`) and nothing is written. `BATCH_PARTIAL` (`context.done`) means a write failed midway: report which files moved.
- With one file the data is that file's result; with several it is `{to, changed, unchanged, results[]}`.
- `--superseded-by` and `--closed-reason` work with one file only.

## Finishing a Change Request

Only on the user's explicit instruction to merge or close it. `/speclan:merge-cr`, which only the user can start, does the whole merge including the references in code. `finalise-cr` works in both formats.

**Merge**

1. Write the merged parent body to `<root>/.local/tmp/<CR-id>.merged.md`: the user-facing change worked in at the right place, old text replaced, criteria joined and de-duplicated, no rationale. **Numbers:** first check whether code or tests cite the parent's criteria (`node "<plugin root>/scripts/criteria-refs.mjs" find --ids <parent>,<CR> --root <spec root> --repo <project>`). If they do and the user did not ask you to update the code, every existing number stays and a new criterion takes the highest number + 1; otherwise a changed list is numbered anew from `AC1` in list order. Note old → new for every number, the parent's and the CR's (`R-1234 AC3` → `R-1234 AC2`, `CR-0042 AC1` → `R-1234 AC3`). Do NOT write it into the parent yourself.
2. Show the user both resulting texts with `--dry-run` first, then run it without:
   ```bash
   node "<plugin root>/scripts/spec-frontmatter.mjs" finalise-cr <CR file> --outcome merged --user-instructed \
     --by 'claude-code/<model>' --parent-body <root>/.local/tmp/<CR-id>.merged.md [--criteria-map <map.json>]
   ```
   `--criteria-map`, when the merge touches criteria: `{"R-1234": {"2": null, "3": ["R-1234", 2]}, "CR-0042": {"1": ["R-1234", 3]}}`, old number → new ID and number, `null` = removed.

3. **Update the references** right after the merge. In other specs, locked ones included, `--criteria-map` has done it: `specRefs.changed`. Look at every entry of `specRefs.reported` (`unclear`, for example `AC1–AC3`; `removed`: the criterion is gone; `frozen`: leave it; `not-a-spec`) and tell the user. In code and tests only if the user asked for it, otherwise report them. For code, `criteria-refs.mjs apply` does it safely (`skills/merge-cr/SKILL.md` → Step 6). Change each criterion reference by your list. Change them all in one pass, so that a number changed once is not changed again (AC3 → AC2, then AC2 → AC1). References to a removed or replaced criterion need a look: re-point them to the one that replaced it, or report them. By hand, the write guard refuses a changed number in a locked spec: report the place, don't file a CR for it. Report the old → new list and the files you changed.

**Other ways in legacy trees**, if `finalise-cr` refuses for a reason you can't correct, or the user prefers them. Both only on the user's explicit instruction:

- **SPECLAN MCP server**, if its `speclan_transition` tool is available: call it with `target_id: <CR-id>`, `to: "released"` and no body. It answers with the parent's current body and a `parent_revision`. Prepare the merged body as in step 1 (body only, no frontmatter, numbers as in step 1), show it to the user, then call again with `merged_parent_body` and that `parent_revision`. Then do step 3, for other specs by hand. If it says the revision is outdated, start again from the current body.
- **SPECLAN extension**, by the user. It does **not** renumber: the CR's `AC1` can end up next to the parent's `AC1`. After such a merge, compare the parent's list with the one before and look for a number that stands twice.
  - No duplicates: the parent's numbers still hold; only references to the CR's criteria need the parent's ID (step 3).
  - Duplicates in an editable parent: renumber the list, then step 3.
  - Duplicates in a locked parent: the write guard refuses renumbering by hand (`LOCKED_CONTENT_CHANGE`). Don't work around it and leave the references alone. Report the duplicates and the old → new list that is needed. The user can correct the labels in their editor, since renumbering belongs to the merge; do step 3 once that is done.

**Fan-out** (splitting a spec into sub-features or requirements): only through `/speclan:fan-out`, which the user starts. If a spec looks too large, say so and name the command.

SPECLAN marks new text and every new or replacing criterion with the CR itself (OKF: a `[^CR-####]` footnote and a `sources` entry; legacy: an inline link), finishes the CR (legacy: it moves to `change-requests/_archived/`, `cr.path` is the new place) and, when both are locked, moves the parent to the less finished status.

- Deprecation and artifact CRs: leave out `--parent-body`. A deprecation CR can record the successor and the reason with `--parent-superseded-by <F-#### or R-####>` and `--parent-closed-reason <reason>`, only if the user named them.
- `SHRINK_GUARD`: the body would lose more than 60 %. Add `--confirm-shrink` only after the user confirmed the removal.
- `PARTIAL_MERGE`: run it again with the parent's current body.
- `REFERENCES_NOT_UPDATED`: the merge itself stands, a second run is refused. Report the listed places.
- `ARCHIVE_EXISTS` (legacy): a file with that name is in `_archived/` already. Report it; don't delete it.
- `YAML_READING_DIFFERENCE` (legacy): nothing was written. Don't change the frontmatter to get past it: offer the user the two other ways below.
- `CR_NOT_MERGEABLE`: the reason is in `context.reason`, for example a CR on a locked spec that is not in development yet.

**Close**

```bash
node "<plugin root>/scripts/spec-frontmatter.mjs" finalise-cr <CR file> --outcome closed --user-instructed \
  --by 'claude-code/<model>' --closed-reason rejected|cancelled|superseded|duplicate|obsolete [--superseded-by CR-####]
```

## Starting a tree

`<helper> init-tree --root <project>/speclan [--title <t>] [--description <d>] [--no-rules] [--dry-run]`, only when the user wants a tree. New trees are always OKF. It writes the marker `index.md` and the agent rule files `speclan/CLAUDE.md` and `AGENTS.md`. Never create the marker or the tree by hand.

## Refreshing the tree's rule files

Trees started by an older SPECLAN carry older copies of `speclan/CLAUDE.md` and `AGENTS.md`.

- `<helper> rules-upgrade --root <root> --check` only reports: `upgradeAvailable`, and per file `current`, `outdated`, `edited`, `newer` or `missing`.
- `<helper> rules-upgrade --root <root> --user-instructed` replaces the `outdated` files, which are unchanged copies SPECLAN installed. Run it only when the user asks. Edited, newer and missing files are left alone.

Until then the plugin's rules win over those files (Operating Rule 1).

## Other checks

- `stamp-generated <file> --previous <copy> --by …` (OKF): on a locked spec it stamps `generated` and leaves the date alone.
- `index-rebuild --root <root>` (OKF): rewrites only SPECLAN's own `index.md` listings, never a user's `index.md` or a spec. Legacy trees have none.
- `validate-write` is what the write guard runs; there is no need to call it.
- Detection alone: `scripts/detect-speclan.mjs` in the skill directory prints the root (`speclan/`, `specs/speclan/`, `.speclan/`, `.specs/speclan/`, symlinks included), with `--state` the format verdict.
