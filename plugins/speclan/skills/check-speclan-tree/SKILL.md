---
name: check-speclan-tree
description: >-
  This skill should be used when the user asks to "check the speclan tree",
  "validate specs", "lint speclan", "verify spec consistency", "audit the
  speclan directory", "find broken spec links", "check for duplicate IDs",
  "check ID format", "find misplaced requirements", or otherwise wants a
  SPECLAN tree checked for structural, frontmatter, ID-uniqueness, naming,
  placement, and reference-integrity problems. Runs a Node.js checker that
  reports each issue with the rule broken, an explanation, and a fix hint.
metadata:
  version: "1.1.0"
---

# SPECLAN Tree Checker

Scans a `speclan/` tree and reports every consistency violation — file
structure, YAML frontmatter, ID format & uniqueness, directory/naming rules,
entity placement, and cross-reference integrity. Each issue names the **rule
broken**, explains it in one line, and gives a **fix hint**.

The heavy lifting is a zero-dependency Node.js script (`check-tree.mjs`) — no
`jq`/`js-yaml`/external tools. It is the primary agent path; there is no GUI.

## Run (agent path)

### Script location

```
${CLAUDE_PLUGIN_ROOT}/skills/check-speclan-tree/scripts/check-tree.mjs
```

### Command line

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/check-speclan-tree/scripts/check-tree.mjs" [OPTIONS] [speclan-dir]
```

**Options:**
- `--json` — machine-readable report instead of grouped text
- `--strict` — treat warnings as failures (exit 1 on any warning)
- `--fix` — auto-fix safe, unambiguous issues in place, then report what was
  fixed and what remains (see [Auto-fix](#auto-fix--fix))
- `-h, --help` — usage

**Arguments:**
- `speclan-dir` — path to the speclan directory. If omitted, the script
  auto-detects it (walks up looking for `speclan/`, `specs/speclan/`, …), else
  falls back to `./speclan`.

**Exit codes:** `0` = clean (no errors; and no warnings under `--strict`),
`1` = issues found or usage error, `2` = not checked (half-migrated or
update-required tree, or `--fix` on an OKF tree).

**Both formats.** The checker first asks the extension's own detection for the
tree's state, then checks each format by its own rules:
- **Legacy SPECLAN trees** (state `speclan`): all rules below except SPEC023–SPEC031.
- **OKF trees** (state `okf`): frontmatter is read by the SPECLAN product's own decoder, so key names in messages are the `x-speclan-*` forms, and the lifecycle is always `x-speclan-status` (the unprefixed `status` is derived). The OKF rules SPEC023–SPEC031 apply on top. Generated `index.md` / `log.md` files are not reported as strays. `--fix` is refused (exit `2`, `--json`: `"error":"FIX_NOT_SUPPORTED_FOR_OKF"`), because OKF frontmatter is written by SPECLAN tools only.
- **Half-migrated / update-required trees**: nothing is checked or changed, exit `2` with the reason (`--json`: `{"ok":false,"error":"UNSUPPORTED_TREE_FORMAT","state",…}`). Neither rule set fits a tree that is between formats; the extension's migration resolves it.

### Example — a clean tree

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/check-speclan-tree/scripts/check-tree.mjs" speclan
```

```
✓ No issues found — checked 4 entities.
```

### Example — a tree with problems (grouped text, default)

```
speclan/features/F-2000-mismatch-dir/F-2000-wrong-name.md
  ✖ SPEC011 dir-file-name-mismatch  directory "F-2000-mismatch-dir/" contains "F-2000-wrong-name.md" — directory name and entity filename must match
      hint: rename the file to "F-2000-mismatch-dir.md" (or rename the directory to "F-2000-wrong-name/")

speclan/features/F-4000-dup-a/F-4000-dup-a.md
  ✖ SPEC010 duplicate-id  ID F-4000 is used by 2 entities: features/F-4000-dup-a, features/F-4000-dup-b
      hint: IDs must be unique across the whole tree — regenerate one with the speclan-id-generator skill

speclan/features/F-6000-many-issues/F-6000-many-issues.md
  ✖ SPEC005 invalid-id-format  id "F-50" does not match the feature format /^F-\d{4}$/
      hint: use F-#### (zero-padded)
  ✖ SPEC006 id-filename-mismatch  frontmatter id "F-6999" ≠ filename id "F-6000"
      hint: the filename is the source of truth — set id: F-6000, or rename the file/dir to match "F-6999"
  ⚠ SPEC014 h1-title-mismatch  body does not start with an H1 heading matching the title "Many Issues"
      hint: make the first non-empty body line "# Many Issues"

Summary: 11 errors, 2 warnings across 8 files (8 checked)  →  FAIL
```

### JSON report (for tooling / CI)

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/check-speclan-tree/scripts/check-tree.mjs" --json speclan
```

```json
{
  "ok": false,
  "summary": { "errors": 11, "warnings": 2, "filesChecked": 8, "entityCount": 9 },
  "issues": [
    {
      "rule": "SPEC011",
      "name": "dir-file-name-mismatch",
      "severity": "error",
      "file": "speclan/features/F-2000-mismatch-dir/F-2000-wrong-name.md",
      "message": "directory \"F-2000-mismatch-dir/\" contains \"F-2000-wrong-name.md\" — directory name and entity filename must match",
      "hint": "rename the file to \"F-2000-mismatch-dir.md\" (or rename the directory to \"F-2000-wrong-name/\")"
    }
  ]
}
```

Count issues per rule:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/check-speclan-tree/scripts/check-tree.mjs" --json speclan \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const c={};for(const i of JSON.parse(s).issues){const k=i.rule+" "+i.severity;c[k]=(c[k]||0)+1}for(const [k,n] of Object.entries(c).sort((a,b)=>b[1]-a[1]))console.log(String(n).padStart(5),k)})'
```

### Gate warnings too

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/check-speclan-tree/scripts/check-tree.mjs" --strict speclan
```

### Auto-fix (`--fix`)

Rewrites the safe, unambiguous issues **in place** (frontmatter only — no file
moves, no body edits), then reports what was fixed and what still needs a human.
Changes are reversible via `git diff` / `git checkout`.

**Frozen files are never changed.** A `deprecated` spec, and a finished change
request (status `released` = merged or `deprecated` = abandoned, the retired
`merged`/`closed` included, or any file under `_archived/`), is read-only. A
fixable issue in such a file is left as it is and reported as
`(not fixed: frozen)` (`--json`: `"notFixed": "frozen"`); report it to the user
instead of editing the file.

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/check-speclan-tree/scripts/check-tree.mjs" --fix speclan
```

```
speclan/features/F-6000-many-issues/F-6000-many-issues.md
  ✔ SPEC006 id-filename-mismatch (fixed)  frontmatter id "F-6999" ≠ filename id "F-6000"
  ✔ SPEC009 updated-before-created (fixed)  updated (2026-04-01) is earlier than created (2026-05-01)
  ✖ SPEC002 missing-required-field  required field "owner" is missing or empty
      hint: add "owner:" to the frontmatter with a non-empty value

Fixed 2 issues. Summary: 9 errors, 2 warnings remaining across 8 files (8 checked)  →  FAIL
```

**What `--fix` repairs** (only these — everything else needs judgment and is left as a reported issue):

| Rule | Fix applied |
|------|-------------|
| SPEC004 invalid-status | Migrate a retired legacy status: `pending` → `draft` (`merged`/`closed` mark a finished CR, which is frozen: reported, not fixed). Other invalid statuses are left reported. |
| SPEC006 id-filename-mismatch | Set frontmatter `id` to the filename ID (the filename is authoritative) |
| SPEC008 invalid-timestamp | Reformat to a plain `YYYY-MM-DD` **only** for numeric-but-malformed dates (`2026/01/05` → `2026-01-05`, `2026-01-06 09:30` → `2026-01-06`). Dates record calendar days, so the fix never writes a timestamp; it uses string manipulation only and never shifts the calendar day. Free-form dates (e.g. `January 6, 2026`) are left untouched and still reported. Existing valid timestamps are accepted when checking. |
| SPEC009 updated-before-created | Clamp `updated` to `created`'s calendar day (`YYYY-MM-DD`) |

`--fix` is idempotent (a second run fixes nothing) and combines with `--json`
(each fixed issue gets `"fixed": true`; the summary gains a `fixed` count). It
exits `0` only if no issues remain after fixing.

## Fixing by hand after `--fix`

`--fix` repairs only the four rules above. When the user asks to fix the rest, fix only what needs no judgment and report everything else as questions.

**Rules first.** Read `${CLAUDE_PLUGIN_ROOT}/skills/speclan-format/references/spec-rules.md` ("Status and edit modes", "Links", "Relations in the frontmatter"; in an OKF tree also `okf-keys.md` → "Edit modes"; `--fix` is refused there anyway). These rules win over the tree's own `speclan/CLAUDE.md` / `AGENTS.md`, which may be older; lines like "Always refresh `updated:` when you write the file" or "every link fix needs a CR" are superseded.

**Know each file's zone before editing.** One read-many call for all files with issues (run from the project root; one JSON line per file with `zone`, `kind`, `lifecycle.status`, and a final `{"ok":true,"done":N}` line):

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/check-speclan-tree/scripts/check-tree.mjs" --json speclan \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log([...new Set(JSON.parse(s).issues.map(i=>i.file))].join("\n")))' \
  | node "${CLAUDE_PLUGIN_ROOT}/scripts/spec-frontmatter.mjs" read-many - --root speclan
```

Zones: `unlocked` (draft, review, approved: edit freely), `locked` (in-development, under-test, released: frontmatter and content-neutral repairs only), `frozen` and `finished-cr` (no edits), `out-of-scope` (not a spec file).

| Rule | Fix by hand | Report instead |
|------|-------------|----------------|
| SPEC014 | Change the H1 to the title, exactly, case included; never the title (on a locked spec `title` is governed). This passes the write guard on locked specs too, whatever the old H1 said, and leaves `updated` alone. On an unlocked spec, also add a missing `# Title` line. | On a locked spec: a missing H1, or prose before the H1 (the guard treats these as body changes). |
| SPEC018 | Re-point a link whose target moved, was renamed or archived, when exactly one file of that name exists in `speclan/`. Allowed on locked specs, no CR. | Several or no candidates; links meant as examples (`path/to/x.md`); targets outside `speclan/` (remove only on the user's word). |
| SPEC019 | A feature names a goal that does not list it: add the feature to the goal's `contributors` (`Feature.goals` is authoritative; goals never lock). | A goal lists a feature that does not name it back: ask whether to remove it from the goal or add the goal to the feature. |
| SPEC015 (lists) | Nothing. | IDs that exist nowhere, not even in `_archived/`: ask before removing them. |
| SPEC002 | Nothing: never invent an owner or a date. | Missing `owner`, `created`, `updated`, with the values already in use. |
| SPEC017 | On an unlocked CR, a missing `parentId` / `parentType` taken from the folder it sits in. | A missing `changeType` (ask which). On a locked CR the guard refuses all three keys: report once, don't retry. |
| SPEC022 | Nothing: picking a goal is a judgment. | The features without goals. |
| SPEC010, SPEC011, SPEC012, SPEC020, SPEC021 | Nothing: these need moves, renames or new IDs. | Propose the move or new ID; do it on the user's word. |
| SPEC013 | Nothing: a backlog, never a bulk rename. | The count. |

- **`updated` stays.** None of these repairs changes `updated`: it records body or criterion text changes only, never link repairs, H1 or format fixes, or frontmatter-only edits.
- **Edit spec files with the Edit or Write tool only**, so the write guard checks every change. If the guard refuses a write, don't retry it another way: report it with the guard's reason.
- **Frozen files** (deprecated specs, finished CRs) are reported, never edited.
- **Report what you saw:** re-run the checker and give the error and warning counts before and after, the fixes per rule, then the open questions.

## What it checks

Each issue carries a stable `SPEC###` code. **Errors** fail the run; **warnings**
only fail under `--strict`.

| Code | Severity | Rule |
|------|----------|------|
| SPEC001 | error | File has no `--- … ---` YAML frontmatter block |
| SPEC002 | error | Missing/empty required field (`id, type, title, status, owner, created, updated`) |
| SPEC003 | error | `type` not one of `goal, feature, requirement, changeRequest, template` (accepts the `change-request` alias) |
| SPEC004 | error | `status` not in the lifecycle `draft, review, approved, in-development, under-test, released, deprecated` (same set for all entities incl. CRs) |
| SPEC005 | error | `id` fails its format: `G-###` (3 digits), `F/R-####`, `CR-####` (4 digits), Template = UUID v4 |
| SPEC006 | error | Frontmatter `id` ≠ ID parsed from the filename (filename is the source of truth) |
| SPEC007 | error | Declared `type` prefix ≠ id prefix (e.g. `type: goal` with an `F-` id) |
| SPEC008 | error | `created`/`updated` not a valid date (`YYYY-MM-DD`; an ISO-8601 timestamp is still accepted) |
| SPEC009 | error | `updated` is an earlier calendar day than `created` |
| SPEC010 | error | Duplicate ID across the whole tree, including IDs held by archived entities |
| SPEC011 | error | Directory-based entity: directory name ≠ contained `.md` filename |
| SPEC012 | error | Misplaced entity: requirement not under `requirements/`; goal not in `goals/`; child feature under the wrong folder; a requirement or feature nested inside a requirement directory (requirements hold only their file, `artifacts/` and `change-requests/`); a CR not in `<parent>/change-requests/` of a feature or requirement (a tree-level `change-requests/` is an error); a CR whose `parentId` is not the feature or requirement whose `change-requests/` it sits in. Legacy `change-requests/_archived/` is fine. |
| SPEC021 | error | Entity directory has no matching `.md` file (empty/missing entity file) |
| SPEC015 | error / warn | Broken reference: a CR's `parentId` points at a non-existent ID (error). Stale entries in the informal lists `goals`/`feature`/`requirements`/`contributors` are warnings (a hint, never an error) |
| SPEC016 | error | CR `parentType` ≠ the actual type of `parentId`'s target, or the CR's parent (declared or actual) is not a feature or requirement (a goal never gets a CR) |
| SPEC017 | error | CR missing a required field (`parentId, parentType, changeType`) |
| SPEC013 | warn | Filename slug longer than 20 characters |
| SPEC014 | warn | Body's first non-empty line is not `# {title}` (H1 must match the title, no prose before it) |
| SPEC018 | warn | Relative `[…](../x.md)` link in the body doesn't resolve on disk |
| SPEC019 | warn | One-directional link. `Feature.goals` is authoritative: a goal that lists a feature in `contributors` (or the legacy `features`) that does not name the goal gets the hint "remove the feature from the goal's list, or add the goal to the feature if it really serves it (ask the user)"; a feature that names a goal whose non-empty `contributors` omits it gets "add the feature to the goal's `contributors`". Also requirement `feature:` vs. its directory. |
| SPEC020 | warn | Stray `.md` inside an entity subtree that isn't a valid entity file |
| SPEC022 | warn | Top-level feature has no `goals` (sub-features inherit their ancestors' goals and are never reported) |
| SPEC032 | warn | CR `changeType` is not one of `enhancement, bugfix, breaking, deprecation, documentation, artifact`. The label is informal (no step depends on it), so this is never an error. |
| SPEC033 | warn | Filename slug is not kebab-case: lowercase `a-z`/`0-9`, single hyphens, no leading or trailing hyphen |

OKF trees only:

| Rule | Severity | Checks |
|------|----------|--------|
| SPEC023 | error | Unprefixed SPECLAN key (`owner`, `created`, `parentId`, …) in an OKF file; SPECLAN treats such a tree as half-migrated |
| SPEC024 | error | Status pair mismatch: `status` ≠ the value derived from `x-speclan-status` (specs: draft/review → draft, approved…released → stable; CRs: up to under-test → draft, released → deprecated; deprecated → deprecated) |
| SPEC025 | warn | `type` is not the prose name (`Goal`, `Feature`, `Requirement`, `Change Request`) |
| SPEC026 | error | `x-speclan-status-history` is not a list, has an entry without `status`/`at`, breaks the chain (`from` ≠ previous `status`), or its last entry ≠ the current `x-speclan-status` (a status switch without its history entry). An absent history is fine. |
| SPEC027 | error | Supersession: `x-speclan-superseded-by` does not resolve, names the wrong kind (a Goal needs a Goal; a Feature or Requirement needs a Feature or Requirement), `superseded_by` is missing, not relative, does not resolve, or points at another file. The successor's own status is not checked: it may have been deprecated later, and a reactivated spec keeps its successor. A recorded successor is never rewritten, so the hints say to report to the user. |
| SPEC028 | error | YAML 1.1 (what SPECLAN decodes with) and YAML 1.2 read a value differently (e.g. an unquoted date) |
| SPEC029 | warn | Inline `(CR-####)` in the body; merged CRs are cited with a `[^CR-####]` footnote plus a `sources` entry |
| SPEC030 | error | `x-speclan-closed-reason` is not one of `rejected, cancelled, superseded, duplicate, obsolete` |
| SPEC031 | warn | `description` misused: present on a Change Request, spans several lines, or is longer than ~120 characters. A missing description is fine: it is optional metadata ("role; reading hint"). |

Templates are not checked (as before), so the template status-pair rule (warn-only) has no check here yet.

**SPEC004** (legacy statuses only), **SPEC006, SPEC008, SPEC009** can be repaired automatically with `--fix`, in legacy trees only, and never in a frozen file (deprecated spec or finished CR).

### SPEC013 — slug length

The `-slug` after an entity ID is capped at **20 characters**. Windows still
refuses paths over 260 characters; features nest several levels deep and
directory-based entities repeat their slug at the leaf
(`F-####-slug/F-####-slug.md`), so every character costs twice on the way down.

The hint suggests a shortened slug cut at a word boundary, so the filename stays
a readable prefix of the title rather than a word chopped mid-way. `title:` is
never shortened — only the filename.

It is a **warning, not an error**, on purpose: trees built before the cap are
full of longer slugs (on the legacy reference tree, lowering the cap from 25 to 20
added 264 warnings), and renaming one means renaming its directory, the file
inside it, and every reference pointing at it. Treat it as a rule for new specs and a backlog
for old ones, not a signal to bulk-rename. The check is name-derived, so it also
fires on entities whose frontmatter is missing or unparseable.

**Not linted**: `templates/`, `artifacts/`, `_archived/`, `.local/`,
dot-directories, and root docs (`mission.md`, `vision.md`, `AGENTS.md`,
`CLAUDE.md`, `README.md`).

**Exception — archived IDs still count.** `_archived/` is walked for entity IDs
even though nothing inside it is linted: an archived entity keeps its ID, so a
live entity reusing one is reported as SPEC010, naming the archived path as
`... (archived)`. Both shapes count — a flat `CR-####-slug.md` and a change
request stored as its own directory. The issue is always attached to the *live*
file, so `--fix` never touches an archived file. The summary line reports how
many archived IDs were reserved (`summary.archivedIdsScanned` in `--json`).
Duplicates *between two archived* entities are not reported.

## Gotchas

These are calibrated against real speclan trees — the checker deliberately does
**not** flag them:

- **A slug need not spell out its `title`.** `F-3683-security-and-authenticati/`
  matching its own `.md` is valid even though the slug is cut mid-word and drops
  most of the title. SPEC011 only fires on a true dir≠file mismatch, and the only
  things checked about slug *content* are its length (SPEC013) and its
  characters (SPEC033, kebab-case). Filenames are
  identifiers, not prose — `title:` carries the full wording.
- **`type: change-request`** (kebab) is accepted alongside `changeRequest` — it
  is the dominant on-disk spelling and a documented tooling alias.
- **A requirement's parent is structural.** `feature:` in requirement
  frontmatter is optional (the `…/F-####/requirements/` directory is
  authoritative). When present, it must resolve and agree with that directory
  (else a SPEC019 warning), but its absence is never an error.
- **CR narrative lives in the body**, so `description`/`changes` are *not*
  required frontmatter — only `parentId`, `parentType`, `changeType` are.
- **`changeType: artifact`** is valid (SPECLAN's tools label artifact CRs with
  it), and an unknown label is only a warning (SPEC032).
- **Goal ↔ feature links are informal.** A goal or feature without links is
  fine; `Goal.features` (legacy) is read like `contributors`, never required.
- **Date-only vs timestamp on the same day** (`updated: 2026-05-21` after
  `created: 2026-05-21T08:…Z`) is not a SPEC009 hit — comparison is by calendar
  day when either value is date-only.

Warnings can be voluminous on a large, evolving tree (slug/title drift, missing
`goals`). That is expected — filter by `severity: "error"` in `--json` mode, or
run without `--strict` to keep the exit code driven by errors only.

## Troubleshooting

| Symptom | Cause / fix |
|---------|-------------|
| `ERROR: SPECLAN directory not found` | Pass the path explicitly: `check-tree.mjs path/to/speclan`. Auto-detect needs a `speclan/` (or `specs/speclan/`, `.speclan/`) with a `features/` or `goals/` child at or above the cwd. |
| Exit 1 but only warnings listed | You passed `--strict`. Drop it to let errors alone drive the exit code. |
| A real entity is reported `SPEC020 stray-file` | Its filename doesn't match `<ID>-<slug>.md` (G/F/R/CR), or it sits loose inside an entity directory. Rename it or move it under `artifacts/`. |
| `SPEC021` on a directory you expected to be an entity | The directory has no `<dirname>.md` inside it — create the entity file or remove the empty directory. |

## Related skills

- **`speclan-format`** — the authoritative rule definitions this checker enforces.
- **`speclan-id-generator`** — regenerate a colliding or malformed ID.
- **`speclan-query`** — list/filter entities (this checker reuses the same
  filename-is-truth and tree-walk conventions).
