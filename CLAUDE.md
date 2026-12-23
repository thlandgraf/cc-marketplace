# Notes for working in this repository

## Files that come from the SPECLAN main project

These files are **built or generated in the SPECLAN project and only copied here**. Their source code is not in this repository:

- `plugins/speclan/scripts/spec-frontmatter.mjs`
- `plugins/speclan/scripts/spec-tree-state.mjs`
- `plugins/speclan/skills/speclan-id-generator/scripts/generate-id.mjs`
- `plugins/speclan/skills/speclan-format/references/okf-keys.md`

Never edit, reformat or "fix" them here, not even for a small bug: the next copy would overwrite it, and the plugin would decide differently from SPECLAN. Change them in the SPECLAN project, build there, and replace the whole file. Checksums and the steps after replacing: `plugins/speclan/scripts/VENDORED.md`. A test compares the three scripts with those checksums.

Everything else in `plugins/speclan/scripts/` and the skills' own scripts are written here and can be edited.
