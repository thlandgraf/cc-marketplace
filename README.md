# Digital Dividend Plugin Marketplace

[![SPECLAN on VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/DigitalDividend.speclan-vscode-extension?label=SPECLAN&color=007ACC&logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=DigitalDividend.speclan-vscode-extension)
[![Claude Code](https://img.shields.io/badge/topic-claude--code-orange?logo=github&logoColor=white)](https://github.com/topics/claude-code)
[![spec-driven-development](https://img.shields.io/badge/topic-spec--driven--development-blue?logo=github&logoColor=white)](https://github.com/topics/spec-driven-development)
[![BMAD-METHOD](https://img.shields.io/badge/topic-bmad--method-1e40af?logo=github&logoColor=white)](https://github.com/topics/bmad-method)

Claude Code plugins for specification-driven development, project governance, task management, and 3D objects.

This repo is intended to be cloned and customized to fit your software development process. Fork it, adjust the plugins to match your workflows, and use it as a starting point rather than a fixed dependency.

## Plugins

### SPECLAN


Claude Code helper for the [SPECLAN](https://marketplace.visualstudio.com/items?itemName=DigitalDividend.speclan-vscode-extension) VSCode extension - manage project specifications as interlinked markdown files.

![Speclan](plugin-banner.gif)

> **Using BMAD?** See the [BMAD Integration Guide](BMAD.md) for a full walkthrough of the round-trip workflow between BMAD and SPECLAN.

#### Capabilities

| Flow | Description |
|------|-------------|
| **Ask** | Query specs with full context — hierarchy, relationships, status |
| **Grill** | Interview the user question-by-question to harden specs before approval |
| **Impl → Spec** | Sync session work to SPECLAN specifications |
| **Spec → Impl** | Plan, implement, and review approved specs (manual three-phase workflow) |
| **BMAD → Speclan** | Convert BMAD planning artifacts (PRD, Epics) to SPECLAN format |
| **Speclan → BMAD** | Generate BMAD-standard PRD from approved specs (two approaches: BMAD-native or standalone converter) |
| **Speckit → Speclan** | Convert speckit specifications to SPECLAN format |
| **Speclan → Speckit** | Inject approved SPECLAN specs into speckit commands |

#### Skills

Type `/speclan:<name>`, or just ask: Claude starts most of them by itself. See the [plugin README](plugins/speclan/README.md) for hooks, permissions and requirements.

| Skill | Description |
|-------|-------------|
| `/speclan:ask` | Answer spec questions with full context: hierarchy, relationships, status |
| `/speclan:grill` | One-question-at-a-time interview that removes ambiguities, contradictions and gaps before approval (`--language` for other languages) |
| `/speclan:status` | Check project setup, tree format and spec statistics |
| `/speclan:check-speclan-tree` | Check the tree for structural, naming, ID and link problems |
| `/speclan:sync-from-session` | Turn session work into specs (`--dry-run` to preview) |
| `/speclan:plan-manual` | Create a manual implementation plan from approved specs |
| `/speclan:implement-manual` | Implement the next pending item from a manual plan |
| `/speclan:review-manual` | Review all in-review items for spec compliance and code quality |
| `/speclan:implement-custom:sequential` | Work through a custom plan file item by item |
| `/speclan:from-bmad`, `/speclan:from-speckit` | Import BMAD planning artifacts or speckit specs (typed only) |
| `/speclan:to-bmad`, `/speclan:to-bmad-prd` | Generate a BMAD PRD with BMAD's own workflow, or standalone (typed only) |
| `/speclan:merge-cr` | Merge finished Change Requests into their spec, with `--update-codebase` also the references in code (typed only) |
| `/speclan:fan-out` | Split a spec that has outgrown its level (typed only) |
| `/speclan:to-speckit` | Hand approved features to speckit (typed only) |
| `speclan-format`, `speclan-query`, `speclan-id-generator` | Format rules, queries and IDs that Claude uses by itself |

#### Agents

| Agent | Description |
|-------|-------------|
| `feature-verifier` | Deep 5-layer verification of feature implementation against specs |
| `requirement-verifier` | Verify individual requirements are satisfied by code |
| `implementation-order` | Analyze feature dependencies and determine optimal build order |
| `bmad-converter` | Bidirectional conversion between BMAD-METHOD and SPECLAN formats |
| `speckit-converter` | Bidirectional conversion between speckit and SPECLAN formats |
| `code-hygiene-reviewer` | Review code structure, naming, duplication, dead code, type safety |
| `architecture-reviewer` | Review design patterns, SOLID principles, coupling, module boundaries |

#### Hooks

| Event | Behavior |
|-------|----------|
| `SessionStart` | Detects the spec tree and its format, counts specs, names outdated rule files |
| `PreToolUse` (Write/Edit) | Checks every write under `speclan/` with SPECLAN's own rules and refuses invalid ones |
| `PostToolUse` (Bash) | Reports a tree that a shell command left half-migrated |

#### Manual Implementation Flow

Three-phase workflow for implementing approved specs with human oversight at each stage:

```
/speclan:plan-manual → /speclan:implement-manual → /speclan:review-manual
```

**1. Plan** — `/speclan:plan-manual` queries all approved specs and generates a plan file at `speclan/.local/plans/`. The plan is a pure-data checklist with checkbox states tracking progress. Only approved items and their ancestor chain are included.

**2. Implement** — `/speclan:implement-manual` picks up the plan file and implements the next `[ ]` item. Run repeatedly — each invocation implements one feature (with all its requirements) or one individual item. Checkboxes transition: `[ ]` → `[~]` → `[?]`.

**3. Review** — `/speclan:review-manual` reviews ALL `[?]` items at once, verifying spec compliance (acceptance criteria) and code quality (hygiene + architecture subagents). On acceptance, checkboxes transition `[?]` → `[x]`.

```
Plan file checkboxes:  [ ] pending → [~] in-dev → [?] in-review → [x] done
Spec statuses:         approved → in-development → under-test (unchanged by review)
```

Spec files are read-only during review — status transitions to `released` happen after human testing.

#### Entity Hierarchy

```
Goal (G-###)
  └── Feature (F-####)  [tree structure, directory-based]
        └── Requirement (R-####)  [directory-based, acceptance criteria inline]
```

Plus: ChangeRequest (CR-####) for modifying locked entities, Template (UUID) for spec scaffolding.

#### Directory Structure

```
speclan/
├── goals/           # G-### Strategic goals (flat files)
├── features/        # F-#### Feature tree (hierarchical directories)
│   └── F-1234-my-feature/
│       ├── F-1234-my-feature.md
│       ├── requirements/
│       │   └── R-5678-some-req/
│       └── change-requests/
└── templates/       # Specification templates
```

#### Status Lifecycle

```
draft → review → approved → in-development → under-test → released → deprecated
```

Specs in `draft`, `review`, `approved` are directly editable. In locked statuses (`in-development`, `under-test`, `released`) the agreed text changes only through a Change Request; new behaviour is added as a new draft below. `deprecated` is frozen.

---

### SPECLAN Engineering

Companion to `speclan` for writing new specs together with Claude. Installing it installs `speclan` too. See the [plugin README](plugins/speclan-engineering/README.md).

| Skill | Description |
|-------|-------------|
| `/speclan-engineering:brainstorm` | Turn a rough thought into one to three specs |
| `/speclan-engineering:brainstorm-plus` | The same with parallel subagents and several brainstorming techniques |
| `/speclan-engineering:hlrd` | Import a requirements document (HLRD, PRD) into a full spec tree |

---

### Constitution

Manage project constitution files - rules, best practices, patterns, and guardrails for LLM/coding agents.

#### Skills

| Skill | Description |
|-------|-------------|
| `/constitution:check` | Check code or session work for constitution violations |
| `/constitution:add` | Add rules, best practices, or guidelines to the constitution |
| `/constitution:clarify` | Clarify or refine existing constitution rules |
| `constitution-format` | Foundational knowledge for constitution file structure and conventions |

---

### Todo

Filesystem-based task management with git integration - track tasks through open/wip/done lifecycle.

#### Skills

| Skill | Description |
|-------|-------------|
| `/todo:add` | Create a new task in the todo system |
| `/todo:start` | Start working on a task - move to wip, create branch, assign |
| `/todo:update` | Log implementation progress - auto-detect work from git diff |
| `/todo:done` | Mark a task as complete - move to done, finalize log |
| `todo-format` | Foundational knowledge for todo file structure and lifecycle |

#### Hooks

| Event | Behavior |
|-------|----------|
| `SessionStart` | Detects todo/ directory and provides task context |
| `PreToolUse` (Read/Write/Edit) | Auto-injects todo format knowledge when accessing task files |

#### Directory Structure

```
todo/
├── open/    # Pending tasks
├── wip/     # Work in progress
└── done/    # Completed tasks
```

---

### Vision Objects

Create 3D objects as USDZ files for Apple Vision Pro, AR Quick Look and RealityKit from a description. Claude models them in Node.js, without Blender. See the [plugin README](plugins/vision-objects/README.md).

#### Skills

| Skill | Description |
|-------|-------------|
| `/vision-objects:vision-object` | Model an object, validate the USDZ for Apple devices, then evaluate and improve it (`--iterate`, default 2 rounds) |

---

## Requirements

- Claude Code CLI

### Plugin-Specific Requirements

| Plugin | Requires |
|--------|----------|
| speclan | SPECLAN directory (`speclan/`), Node.js 20 or later |
| speclan-engineering | The `speclan` plugin (installed with it) |
| constitution | Constitution file (`constitution.md`) - created automatically |
| todo | Todo directory (`todo/`) - created automatically |
| vision-objects | Node.js 20 or later, `usdchecker`, `usdrecord` and `usdcat` (part of macOS; the skill explains how to install them elsewhere) |

### Optional Dependencies

| Dependency | Required By |
|------------|-------------|
| **BMAD-METHOD** | `/speclan:from-bmad`, `/speclan:to-bmad`, `/speclan:to-bmad-prd` |
| **speckit plugin** | `/speclan:to-speckit` |

## License

MIT
