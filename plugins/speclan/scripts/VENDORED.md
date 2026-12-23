# Built files

These files are built in the SPECLAN project and copied here, so that the plugin
decides exactly as SPECLAN does. Do not edit them by hand: replace the whole file
and update its sha256 below. They are minified and
need Node 20 or later and nothing else. Licences of the open-source packages inside: `THIRD-PARTY-NOTICES.md`.

| File | Purpose | sha256 |
|---|---|---|
| `spec-frontmatter.mjs` | reads, creates, checks and moves specs; the write guard's rules | `a8e9ad62faee7d20a75cba31197c6e8c1c402157e772e8879a14b6969690c87a` |
| `spec-tree-state.mjs` | finds out a tree's format (legacy, OKF, half-migrated) | `6f50b74d12af514edd47dcebcae197f7c509fbc8eba94b09b31191a8a3f75c10` |
| `../skills/speclan-id-generator/scripts/generate-id.mjs` | picks new entity IDs | `59359ea1a555cb30e8a1bd5afd598b29dba86c1a5afc800cf50a2aceb6aa31de` |

`../skills/speclan-format/references/okf-keys.md` is generated too (SPECLAN's rules for OKF trees). Refresh it with the scripts: `spec-frontmatter.mjs init-tree --root <empty folder>/speclan` writes the current text as `CLAUDE.md`; copy it without its frontmatter below our comment.

- **Commands:** `node spec-frontmatter.mjs --help`; how the skills use them: `../skills/speclan-format/references/helper-commands.md`.
- **Input:** some commands read stdin whenever it is not a terminal. Always pass a body or `</dev/null`, otherwise they wait.
- **Security:** executable frontmatter (`---js` and similar) and `!!js/*` YAML tags are refused, never evaluated. The tests in `../test/` check this and must stay. Callers treat `decodeError` and `parseError` as "refuse".
- **After replacing a file:** run `node --test plugins/speclan/test/*.test.mjs` and `node .claude/skills/run-speclan-id-generator/driver.mjs` from the repository root.
