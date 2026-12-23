# Cross-Linking Imported Specs

### 13. Cross-Link Entities

After the full specification tree exists on disk, scan all generated files and insert inline relative markdown links wherever one spec's prose mentions functionality defined in another spec. Edit only the files this import created. They are new, so no backup copy, `stamp-generated` or `updated` change (those are for re-import updates of existing specs). Then finish per converting.md §6 (OKF `index-rebuild`, tree check).

**Step 1 — Goal contributing-features links (mandatory, goals this import created):**

Goal files have a `contributors:` frontmatter field listing feature IDs. For each goal, generate a "Contributing Features" section in the body with **mandatory links** to every contributing feature. Do NOT rely on text matching for these — generate them directly from the `contributors` array:

```markdown
## Contributing Features

- [Core Gameplay](../features/F-0471-core-gameplay/F-0471-core-gameplay.md) — alien grid, player controls, scoring
- [Audio Engine](../features/F-0180-audio-engine/F-0180-audio-engine.md) — synthesized march bassline and effects
```

Every feature ID in `contributors` MUST have a working markdown link. Since goals live in `speclan/goals/`, the path is always `../features/F-XXXX-slug/F-XXXX-slug.md`.

**Step 2 — Build entity index:**

Collect all generated entities into a lookup table:

```
{ title (lowercase) → relative file path from speclan/ }
{ slug keywords → relative file path from speclan/ }
```

For each entity, index:
- Full title (e.g., "Destructible Shields")
- Significant title fragments (e.g., "shield erosion", "alien grid", "march bassline")
- Slug keywords from the directory name (e.g., `F-0384-destructible-shields` → "destructible shields", "shields")
- Do NOT index generic words ("Core", "System", "Management")

**Step 3 — Scan and link:**

For each generated `.md` file (except goals — already handled in step 1), scan the **body content only** (below the closing `---` of frontmatter):
- Match mentions of other entities' titles or key phrases (case-insensitive)
- Replace the **first occurrence** in each file with a relative markdown link
- Compute the relative path from the current file's directory to the target file

**Priority scan sections** (most likely to contain cross-references):
1. **Out of Scope** — explicitly names what other features handle
2. **Overview / Business Context** — often references related capabilities
3. **In Scope** — may mention adjacent feature boundaries
4. **Success Criteria** — may reference related quality attributes
5. **Acceptance Criteria in requirements** — may reference related features

Example — in `F-0024-core-gameplay.md`:
```markdown
# Before:
- Shield rendering and erosion (covered by Destructible Shields)

# After:
- Shield rendering and erosion (covered by [Destructible Shields](../F-0414-destructible-shields/F-0414-destructible-shields.md))
```

**Rules:**
- **First mention only** — link the first occurrence per target per file, not every mention
- **No self-links** — never link an entity to its own file
- **Body only** — never modify frontmatter or the `# Title` H1 heading
- **Don't nest links** — skip text already inside a markdown link `[...](...)`
- **Relative paths from the file's own directory** — compute the correct `../` depth from the linking file to the target file. Child features need `../../F-XXXX-sibling/...`. Never use paths relative to `speclan/` root — always relative to the file doing the linking.
- **Parent ↔ child links** — parent feature bodies that mention child features should link to them, and vice versa
- **Cross-feature links** — Out of Scope, Overview, Business Context, and In Scope sections are all prime link targets
- **Scan ALL files** — do not skip any generated file. Every parent feature, child feature, and requirement must be scanned. Partial cross-linking (linking only a few features) defeats the purpose.

**Step 4 — Verify:**
- Spot-check 3-5 files to confirm links resolve correctly
- **Verify goal links** — open each goal file and confirm EVERY contributor has a working markdown link starting with `../features/`
- **Verify cross-feature links** — confirm at least half of parent features have at least one cross-link to another feature
- Confirm no links appear inside frontmatter
- Confirm no self-links
