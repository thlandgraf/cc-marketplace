# Built files

These files are built in the SPECLAN project and copied here, so that the plugin
decides exactly as SPECLAN does. Do not edit them by hand: replace the whole file
and update its sha256 below. They are minified and
need Node 20 or later and nothing else. Licences of the open-source packages inside: `THIRD-PARTY-NOTICES.md`.

| File | Purpose | sha256 |
|---|---|---|
| `spec-frontmatter.mjs` | reads, creates, checks and moves specs; the write guard's rules | `f458a0f85282e225af523c4ac5e4df2a441f28cf23b971a547d9b671bf3870e3` |
| `spec-tree-state.mjs` | finds out a tree's format (legacy, OKF, half-migrated) | `d1fec5e90a3f7888f05e0eea547d6ec897e870ae6a408255b21a7ee744db68fc` |
| `../skills/speclan-id-generator/scripts/generate-id.mjs` | picks new entity IDs | `50f1ecdddc1c006464f0d0aa7b8ee4edff9770f72985f83e079dd9211fd021f8` |

`../skills/speclan-format/references/okf-keys.md` is generated too (SPECLAN's rules for OKF trees). Refresh it with the scripts: `spec-frontmatter.mjs init-tree --root <empty folder>/speclan` writes the current text as `CLAUDE.md`; copy it without its frontmatter below our comment.

- **Commands:** `node spec-frontmatter.mjs --help`; how the skills use them: `../skills/speclan-format/references/helper-commands.md`.
- **Input:** some commands read stdin whenever it is not a terminal. Always pass a body or `</dev/null`, otherwise they wait.
- **Security:** executable frontmatter (`---js` and similar) and `!!js/*` YAML tags are refused, never evaluated. The tests in `../test/` check this and must stay. Callers treat `decodeError` and `parseError` as "refuse".
- **After replacing a file:** run `node --test plugins/speclan/test/*.test.mjs` and `node .claude/skills/run-speclan-id-generator/driver.mjs` from the repository root.
