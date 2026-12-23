# speclan

Claude Code plugin for [SPECLAN](https://marketplace.visualstudio.com/items?itemName=DigitalDividend.speclan-vscode-extension): project specifications as interlinked Markdown files (goals, features, requirements, change requests) in a `speclan/` directory. It lets Claude answer questions about the specs, write them correctly, plan and review their implementation, and import from or export to BMAD-METHOD and speckit.

It works with both on-disk formats, legacy SPECLAN and OKF, and never mixes or converts them. Migration is done by the VS Code extension.

## Install

```
/plugin marketplace add thlandgraf/cc-marketplace
/plugin install speclan@digital-dividend-marketplace
```

Requires Node.js 20 or later on the PATH. To write new specs interactively, add the companion plugin [`speclan-engineering`](../speclan-engineering).

## Skills

| Skill | What it does |
|---|---|
| `/speclan:ask` | Answers questions about the specs with hierarchy, goals, status and change requests |
| `/speclan:grill` | Interviews you one question at a time to harden a spec before approval (`--language de` for other languages) |
| `/speclan:plan-manual` | Writes a checklist plan of everything approved, in implementation order |
| `/speclan:implement-manual` | Implements the next open item of that plan |
| `/speclan:review-manual` | Reviews all implemented items against their specs and for code quality |
| `/speclan:implement-custom:sequential` | Works through a custom plan file item by item |
| `/speclan:sync-from-session` | Turns what was built in the session into specs (`--dry-run` to preview) |
| `/speclan:check-speclan-tree` | Checks the tree for structural, naming, ID and link problems |
| `/speclan:status` | Shows the setup, the tree format and spec counts |
| `/speclan:from-speckit`, `/speclan:from-bmad` | Import specs; run again later to re-import changes. Only when you type them |
| `/speclan:merge-cr` | Merge finished Change Requests into their spec; `--update-codebase` also moves the references in code and tests. Only when you type it |
| `/speclan:fan-out` | Split a spec that has outgrown its level; `--plan-only`, `--update-codebase`. Only when you type it |
| `/speclan:to-speckit`, `/speclan:to-bmad`, `/speclan:to-bmad-prd` | Export approved specs. Only when you type them |
| `speclan-format`, `speclan-query`, `speclan-id-generator` | Format rules, queries and IDs that Claude uses by itself |

## Agents

`feature-verifier` and `requirement-verifier` check code against specs. `implementation-order` sorts specs by dependency. `code-hygiene-reviewer` and `architecture-reviewer` review code. `speckit-converter` and `bmad-converter` handle conversions you ask for in plain language.

## What it protects

A hook checks every Write and Edit under `speclan/` with SPECLAN's own rules before it happens. It refuses:

- changes to the agreed text of a spec in development, under test or released (those need a change request)
- any change to a deprecated spec
- broken frontmatter, invalid status moves and mixed formats

If the check cannot run, Claude Code 2.1.295 and later refuses writes under `speclan/`; older versions let them through unchecked. Shell commands are checked afterwards: a tree they left half-migrated is reported.

## Permissions

Skills that Claude may start by itself pre-approve only reading and the plugin's own read-only scripts. The import and export skills, which only you can start, pre-approve file changes and shell commands for their run.

## Development

```bash
claude plugin validate --strict plugins/speclan
node --test plugins/speclan/test/format-guard.test.mjs plugins/speclan/test/okf-vocabulary.test.mjs
claude plugin eval plugins/speclan --scaffold --allow-tools Write Edit Bash --runs 1 --ablation none --no-publish
```

The evals call a model and cost money; see `evals/README.md`. `scripts/VENDORED.md` lists the files built in the SPECLAN repository, which must not be edited here.
