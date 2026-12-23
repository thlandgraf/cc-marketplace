# SPECLAN Spec Rules (both tree formats)

These rules hold in legacy and OKF trees alike; only the key spelling differs (legacy keys shown, OKF keys in `okf-keys.md`). In an OKF tree `okf-keys.md` says the same in its own words and wins where they differ. Read this file before writing any spec in a legacy tree.

**Precedence.** These rules (and in OKF `okf-keys.md`) win over a tree's own `speclan/CLAUDE.md` / `AGENTS.md`, which may be older (0.9.24 or before). Superseded lines you may find there: "Always refresh `updated:` when you write the file" (legacy); "give every Goal, Feature and Requirement you create one description" and "Always refresh `x-speclan-updated`" (OKF 0.9.20); "every link fix needs a CR".

## Entities

Goal `G-###` → Feature `F-####` (a tree of sub-features) → Requirement `R-####`; Change Request `CR-####` (changes a locked Feature or Requirement); Template (UUID v4). These five are the whole set: never create Scenario, AcceptanceCriterion or Test entities or `S-`/`AC-`/`T-` IDs. Acceptance criteria are a checkbox list in a body.

## Context and coherence

The path from the root feature down to a spec is its **context chain**. A spec is understood together with it.

**Reading a spec** (to answer, implement or verify) means reading:
1. every ancestor feature, from the root feature down;
2. the goals of the spec and of its ancestors: they say why, and are not something to implement;
3. the product-wide feature, if the tree has one: a root feature whose text or `description` says that it applies to every spec;
4. the linked specs whose sentence says that this spec depends on them.

**What stands above applies below.** A feature's statement binds everything beneath it, whatever the feature's status (except `deprecated`), so a `draft` parent binds too. A child makes it concrete and never cancels it. An exception is named in the ancestor's own statement (a CR when the ancestor is locked).

**Say it once**, at the highest place where it is completely true. Never repeat an ancestor's statement in a child.
- True for several branches: a spec of its own, linked in a sentence from every affected spec outside its branch. Without the link it does not apply there.
- True for the whole product: the product-wide feature.

**Placement.** A child is a part of what its parent describes, and the whole chain is true for it. If it fits two places, put it where users would look and link from the other.

**Before creating a spec or changing its content**, check:
1. the context chain with its goals and the product-wide feature;
2. siblings and direct children, and every spec beneath it when a statement they inherit changes;
3. the specs it links to and the specs that link to it (search for its ID);
4. the whole tree, by searching for the central terms of the change.

**Contradiction found** (both statements cannot be true at once): name both places, propose a solution, and wait for a person. Until then neither implement nor write on about that point. Never pick a side silently, not even in unlocked specs: no status, date or level decides. The decision then goes into the spec, on a locked one through a CR of type `bugfix`. An open CR that differs from its parent is no contradiction.

**Undecided.** Never fill a gap with a guess. Write the question into the spec, in the form that reads better: `[OPEN: What happens when the connection drops?]` in the text, or a list under `## Open Questions`.
- Fine in `draft` and `review`; best settled before `approved`. That is a recommendation, not a lock: the user decides, and nothing blocks the step. Before a move to `approved`, search the file for `[OPEN:` and `## Open Questions`. If one is left, name the questions with your recommendations (below) and ask once whether to answer them first or approve anyway, then do what the user says. If the user already said to approve despite open questions, approve and name them in the report. Never approve such a spec on your own initiative.
- Approving with questions left does not remove them.

**Using a spec with open questions.** Point them out every time the spec is used: before you derive facts from it (an answer, another spec, tests, documentation) and before an implementation starts. Include open questions in its ancestors that bear on the task, and gaps you find yourself. Find them with Grep: `\[OPEN:|^## Open Questions`. Ask the user to settle them, and for each question:
1. look through the related specs (the checks above) for what they already say or imply;
2. propose the best solution, marked **recommended**, with the reason and the specs it rests on; if no spec helps, say that it is your own judgement;
3. name real alternatives, if there are any.

- A recommendation is not an answer until the user accepts it; never present or build it as a fact. Then write the answer in (next paragraph), and do it **before** the spec moves to `in-development`.
- If the user leaves a question open, go on with the rest and say which part of the result depends on it.
- **Agents that cannot ask the user** return the open questions with recommendations in their report. The calling skill asks.

**When a question is answered**, the spec states the answer and leaves no trace of the question, in one edit:
- Write the answer as ordinary spec text where the statement belongs, never as question plus answer: `[OPEN: What happens when the connection drops?]` becomes "When the connection drops, the export resumes at the last completed page."
- Add or adjust an acceptance criterion where the answer can be checked.
- Remove the `[OPEN: …]` marker or the list item, and with the last item the `## Open Questions` heading.
- Partly answered: write in what is settled and reduce the question to what is still open.
- Unlocked spec: edit directly (a body change: `stamp-generated` or `updated`). Locked spec: a CR whose `## Change` quotes the question and gives the text that replaces it.

## Body

GitHub-flavoured Markdown after the frontmatter. The first line is `# Title`, equal to the frontmatter `title`.

| Type | Required | Recommended |
|---|---|---|
| Goal | `# Title` | `## Overview`; the objective and how success is measured |
| Feature | `# Title`; `## Acceptance Criteria` | `## Overview`, `## Scope` (in / out), `## User Stories` |
| Requirement | `# Title`; `## Acceptance Criteria` | `## Overview` |
| Change Request | `# Title`; a section describing the change; `## Acceptance Criteria` | `## Overview` |

`## Acceptance Criteria` is never empty or prose only: it holds a checkbox list with at least one `- [ ]` criterion. Body templates per type: `writing-guide.md`. render-new's placeholder body (empty stdin) has `# Title` but no `## Acceptance Criteria`, so always pass a real body.

**Project templates.** Before generating a Goal, Feature or Requirement, look in `speclan/templates/goals/`, `templates/features/` or `templates/requirements/`. When one fits, write the body in the template's sections (the required sections still apply) and pass `--template <file>` together with the body (it adds the template's own frontmatter keys, e.g. tags; your body replaces the template's). Change Requests have no templates.

## WHAT, not HOW

A spec tells WHAT a user of the product can observe, not HOW it is built.
- **In the spec:** user-visible behaviour, and for a technical product its outward interfaces: commands and flags, APIs, file formats, limits, error messages.
- **Out of the spec:** the internals: modules, classes, internally used libraries, algorithms, database schema, source file paths. They go into the code, the project documentation or an artifact.
- **Non-functionals as outcomes:** "paths stay under 260 characters", not "use the path-budget module".
- **A HOW that is a constraint stays:** a prescribed platform, technology or architectural boundary is stated as a requirement in its own right.

## Acceptance criteria

Seven markers, never another: `[ ]` open · `[x]` done · `[f]` failed · `[~]` in progress · `[>]` deferred · `[-]` canceled · `[!]` important. Only the marker is progress; the text after it is spec text.
- An agent sets `[~]` only on evidence (a passing test, or a successful walk through the real product) and `[f]` on evidence that the criterion is not met; `[>]` and `[-]` only when a person told it to.
- `[x]` and `[!]` are set by a human only, never by an agent, not even on instruction.
- Changing a criterion's text, adding or removing one is a body change (a CR when the spec is locked).

**Labels.** Start every criterion with `AC<n>: `, e.g. `- [ ] AC1: The total is shown`. Code, tests and other specs refer to it as `R-1234 AC1`. The number is a name within this spec, not the position in the list.
- **New list:** number from AC1 in list order. A CR's criteria have their own numbers, from AC1.
- **Editing a list renumbers nothing.** A new criterion takes the highest number + 1, wherever it stands; a reworded one keeps its number; the number of a removed one is never used again (take it into account when it was the highest). Order and numbers may differ, that is intended.
- **Unlabelled list:** whoever edits or implements the spec numbers it in its current order, markers untouched. No bulk runs over a tree. On a locked spec this is allowed directly, without a CR and without an `updated` change (OKF: still run `stamp-generated`, which leaves the date alone). Changing or removing an existing label there needs a CR.
- **A CR merge and a fan-out do renumber:** every list that changed is numbered anew from AC1 in list order, and whoever does it updates the references in code, tests and other specs (`helper-commands.md` → Finishing a Change Request). **Exception:** when code cites the spec and the user did not ask you to update the code, existing numbers stay and a new criterion takes the highest number + 1, so that no reference silently changes its meaning.
- It is a label, not an ID: `AC-####` stays forbidden.

## Links

- A spec may link to anything inside `speclan/`: specs, CRs, spec artifacts, project artifacts. **Always relative** to the linking file, and check that the target exists.
- **The sentence around a link says how the specs relate**, so that the reader knows whether to read it: "Totals are rounded according to the [Rounding Rules](…)". Avoid bare "See also" lists. Link every spec outside the context chain that this one depends on.
- External URLs (standards, public docs, tickets) are free.
- **Never link into the source code** or other files outside `speclan/`: the code is the HOW; the code may name the spec ID instead.
- Re-pointing a link whose target moved, was renamed or archived is a content-neutral repair, allowed on locked specs.

## Artifacts

- **Spec artifacts** (`artifacts/` beside a Feature, Requirement or CR; backing files, not part of the body). Unlocked parent: copy or delete directly. Locked parent: never add or remove a canonical artifact directly; that goes through a CR (`changeType: artifact`) that stages `<base>.CR-####-<slug>.<ext>`, canonical only after the merge (never treat a staged name as canonical). Deprecated parent: no changes. A removal CR's body starts with "`<file>` was deleted — describe what implications this has on the specification."; fill it in, keep it.
- **Project artifacts** (`speclan/artifacts/`, nested freely): direct file operations at any time; link them with plain relative links.
- **Filenames** in any `artifacts/`: Unicode letters and digits plus `.` `-` `_` (others become `-`); base name ≤120, extension ≤30 code points; not `CON PRN AUX NUL COM1-9 LPT1-9`; never the CR-staging pattern `<base>.CR-####-<slug>.<ext>`; valid UTF-8 and non-empty; names differing only in case are the same name.
- **Images** (`png jpg jpeg gif webp svg`) may be embedded inline, only from the spec's own local `artifacts/` (`![Mockup](artifacts/login-mockup.png)`); other files are plain links.

## Status and edit modes

`draft → review → approved → in-development → under-test → released → deprecated`. **Goals** have the short lifecycle `draft → review → approved → deprecated`: they are never locked and never get CRs; an approved goal stays directly editable.

| Zone | Statuses | Frontmatter | Checkbox marker | Body / criterion text |
|---|---|---|---|---|
| unlocked | draft, review, approved | edit | edit | edit |
| locked | in-development, under-test, released | edit | edit | **CR** |
| frozen | deprecated | no | no | no |

- Also direct on a locked spec: content-neutral repairs (link fixes, re-pointing, meaning-preserving spelling or formatting, missing `AC<n>: ` labels) and new `draft` children. A spelling fix passes SPECLAN's write check when it is word for word: only misspelt words replaced, each at least 4 letters, at most 2 letter edits per word, no digits, no negation or modal word (not, never, must, should, …), punctuation and markup unchanged. Such a fix is a repair, edited directly, never a CR; okf-keys' "In doubt → CR" does not apply to it. A wider repair or a fan-out that is refused: tell the user, don't file a CR for it.
- **Governed keys** on a locked spec change only through a CR: `type`, `title`, `created`, `parentId`, `parentType`, `changeType` (`id` never changes by hand). All other frontmatter is direct. A locked CR missing `parentId` or `changeType` cannot be fixed directly: report it to the user.
- Parent and child statuses are independent (a child may lead or lag its parent). Never derive, propose or "fix" a status from the statuses of parents or children.
- **`updated`** records content changes only: set it to today's date (`YYYY-MM-DD`; OKF: `stamp-generated` does it) when body or criterion text changes. Not for status moves, checkbox ticks, frontmatter-only edits, adding a child, link repairs, H1 or format fixes, or other content-neutral repairs.
- **Goal-reference cleanup:** after a goal was deleted, removing its ID from a spec's `goals` list and striking through the links to it is allowed on locked and on deprecated specs alike (no CR, no `updated` change). Nothing else on a deprecated spec is.

## Relations in the frontmatter

- **Goal–feature links are informal.** `Feature.goals` is authoritative; the goal's `contributors` is derived from it and brought in line (when they disagree, change the goal, not the feature). Top-level features name goals; a sub-feature inherits them and lists only an additional goal. Legacy `Goal.features` is read like `contributors`, never written. Empty lists are fine.
- **Child lists** (`requirements:`, `features:` on a feature; OKF `x-speclan-requirements:`, `x-speclan-features:`): never start one. When the parent already has one, append the new child's ID (a frontmatter edit, also on a locked parent, no `updated` change). The filesystem is the truth.
- Never write `bundlePath`.

## Retire, never delete

- Deleting is not a step of the method. An agent never deletes a spec file or a CR, not even when the user asks. "Delete feature X" is not an instruction to deprecate it, not even for an unlocked draft: explain that specs are retired, propose deprecating the spec (or closing the CR), and wait for a yes. If the user still wants the file gone, say that deletion is a manual step for them. In OKF a CR file is never deleted, moved or renamed.
- **Unlocked spec:** deprecate directly with `set-status <file> deprecated --user-instructed` (and `--superseded-by <ID>` when another spec replaces it).
- **Locked spec:** only through a **deprecation CR**: `render-new --type changeRequest --parent <ID> --change-type deprecation --title '…' --owner '<your git user email>' --by "claude-code/<model>"` (body file as in SKILL.md → Operating Rules), whose body says what is retired and why. Implementing it means removing the behaviour from the code. Merged on the user's instruction: with `finalise-cr --outcome merged` (no `--parent-body`), in both formats.

## Change Requests

- Only for the body or criterion text of a locked Feature or Requirement. New behaviour that extends a locked spec is a new `draft` child (`render-new --parent <ID>`), not a CR. Never for unlocked specs, frontmatter, ticks or content-neutral repairs.
- The CR's owner is whoever files it (`git config user.email`), not the parent's owner.
- Body: `# Title`, `## Change` (the parent's current statement and what replaces it), `## Rationale` (stays in the CR), `## Acceptance Criteria` with the new criteria and the replacing ones, each replacing one marked `(replaces "<old criterion text>")`, the old text quoted with its label (template in `writing-guide.md`). No `description`, no `changes` key.
- `changeType`: `enhancement | bugfix | breaking | deprecation | documentation | artifact` (informal; `bugfix` = the spec text was wrong, never a code defect).
