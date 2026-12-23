# speclan-engineering

Companion plugin to [`speclan`](../speclan) for **authoring** SPECLAN specifications interactively with Claude Code instead of editing markdown by hand.

Where `speclan` helps you *work with* existing specs (query, implement, review, convert), `speclan-engineering` helps you *craft* new ones: elicit requirements, structure user stories, draft acceptance criteria, and produce well-formed Goals, Features, Requirements, and Change Requests that conform to the SPECLAN format.

## Dependency

This plugin **requires** the `speclan` plugin, in a release that ships its frontmatter helper `scripts/spec-frontmatter.mjs`. It reuses speclan's format and query skills and that helper, and operates on the same `speclan/` tree, in either format (legacy SPECLAN or OKF).

Every spec it creates is rendered by that helper (`render-new`: ID, slug, path and all frontmatter in the tree's format); status and editability are read through it (`read` → lifecycle status and zone). The skills find the helper through the speclan plugin's root: two levels above the loaded `speclan-format` skill's base directory, or next to this plugin (`../speclan` in the marketplace checkout, `../../speclan/<version>` in the plugin cache). See `skills/hlrd/references/entity-content.md`, "Working with the spec tree".

## Install

```
/plugin marketplace add thlandgraf/cc-marketplace
/plugin install speclan-engineering@digital-dividend-marketplace
```

This installs and enables `speclan` too. A `SessionStart` hook warns if `speclan` is still missing, or too old to ship the helper.

## Skills

| Skill | Purpose |
|---|---|
| `/speclan-engineering:hlrd` | Import a requirements document (HLRD, PRD) into vision, mission, goals, features and requirements |
| `/speclan-engineering:brainstorm` | Turn a rough thought into 1–3 specs through an interactive loop |
| `/speclan-engineering:brainstorm-plus` | The same, with parallel subagents applying different brainstorming techniques |

All three follow the SPECLAN lifecycle: unlocked specs are edited directly; a locked spec gets new behaviour as a new `draft` child, and a Change Request only when its agreed text must change; deprecated specs are frozen.
