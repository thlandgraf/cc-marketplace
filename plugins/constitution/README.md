# constitution

Claude Code plugin for a project constitution: one `constitution.md` with the rules, best practices, patterns and guardrails that coding agents must follow in this project.

## Install

```
/plugin marketplace add thlandgraf/cc-marketplace
/plugin install constitution@digital-dividend-marketplace
```

## Skills

| Skill | What it does |
|---|---|
| `/constitution:add <topic or rule>` | Adds a rule, researching current best practice where useful. Creates `constitution.md` if there is none |
| `/constitution:check [file, path or description]` | Checks code, or the session's work, against the rules and reports violations |
| `/constitution:clarify <clarification>` | Rewords or sharpens an existing rule |
| `constitution-format` | How to write effective rules, which Claude uses by itself |

The file is looked up as `constitution.md` or `doc/constitution.md`.
