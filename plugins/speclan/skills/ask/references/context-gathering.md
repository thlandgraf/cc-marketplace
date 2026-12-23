# Context Gathering Procedure

When answering questions about any SPECLAN entity, build a complete contextual picture by following these exploration steps. The goal is to never answer with just a single file — always situate the entity in its hierarchy, relationships, and lifecycle.

`<plugin root>` is the speclan plugin's directory, two levels above the `ask` skill directory. Write it out in every command.

## Contents

- [Step 1: Read the Entity](#step-1-read-the-entity)
- [Step 2: Explore Upward (Ancestors)](#step-2-explore-upward-ancestors)
- [Step 3: Explore Downward (Children)](#step-3-explore-downward-children)
- [Step 4: Explore Sideways (Siblings)](#step-4-explore-sideways-siblings)
- [Step 5: Check Change Requests](#step-5-check-change-requests)
- [Step 6: Assess Status Context](#step-6-assess-status-context)
- [Step 7: Check for Mission/Vision Context](#step-7-check-for-missionvision-context)
- [Depth Guidelines](#depth-guidelines)
- [Output Format: Entity Tree Visualization](#output-format-entity-tree-visualization)
- [Output Format: Single Entity Context Card](#output-format-single-entity-context-card)

## Step 1: Read the Entity

Read the full markdown file; take the frontmatter from `spec-frontmatter.mjs read <file>` (`data.decoded`, legacy key names in both tree formats; status = `data.lifecycle.status`, editability = `data.zone`; see `speclan-format` → "Reading Specifications"). Fields:
- `id`, `type`, `title`, `status`, `owner`, `created`, `updated`
- `goals` array (features), `contributors` array (goals); a requirement's parent feature is its directory (`feature` exists in legacy trees only)
- `parentId` / `parentType` (change requests)
- `tags` (if present — can link to other entities or concepts)

## Step 2: Explore Upward (Ancestors)

### For a Requirement (R-####)
1. The requirement lives under `features/F-####-slug/.../requirements/R-####-slug/R-####-slug.md`
2. Walk up the directory path — each `F-####-slug/` directory IS a parent feature
3. Read each ancestor feature file to understand the chain:
   - Immediate parent feature (the `F-####-slug/` that contains `requirements/`)
   - Grandparent features (any `F-####-slug/` directories above)
   - Top-level feature (the first `F-####-slug/` under `features/`)
4. Collect the `goals` of every feature on that path, not only the top-level one
5. Read those goal files for strategic context

### For a Feature (F-####)
1. Check if nested: `features/F-####-parent/F-####-child/`
2. Walk up to find parent features
3. Collect the `goals` of this feature and of every ancestor, then read the goal files

### For every spec
1. **Product-wide feature:** if a root feature says in its text or `description` that it applies to every spec, read it
2. **Links:** read the linked specs whose sentence says that this spec depends on them
3. What an ancestor states applies to this spec, also from a `draft` ancestor. Include it in the answer when it matters, and say where it stands
4. If two specs contradict each other, name both places and propose a solution; don't choose one silently. If the specs leave the point open (`[OPEN: …]`, `## Open Questions`, or nothing at all), say so instead of guessing, and recommend an answer (SKILL.md → Point Out Open Questions)

### For a Change Request (CR-####)
1. Read `parentId` and `parentType` from frontmatter
2. Read the parent entity (feature or requirement)
3. Then follow the parent's upward chain as above

### For a Goal (G-###)
1. Goals are top of hierarchy — no upward exploration needed
2. Read the `contributors` array to understand which features serve this goal

## Step 3: Explore Downward (Children)

### For a Goal (G-###)
1. Read `contributors` array for feature IDs
2. Use query script with `--parent G-###` to find all contributing features
3. For each top-level contributing feature, list its child features and requirements

### For a Feature (F-####)
1. List subdirectories of the feature's directory:
   - `F-####-slug/` subdirectories = child features
   - `requirements/R-####-slug/` = child requirements
   - `change-requests/CR-####-slug.md` = change requests on this feature
2. Get each child's title and status in one call: `find <feature dir> -name '*.md' -not -path '*/artifacts/*' | node "<plugin root>/scripts/spec-frontmatter.mjs" read-many -` (`decoded.title`, `lifecycle.status`); never grep `status:` lines

### For a Requirement (R-####)
1. Requirements are leaf entities — no child features or requirements
2. Check for change requests: `R-####-slug/change-requests/CR-####-slug.md`

## Step 4: Explore Sideways (Siblings)

### For a Requirement
1. Go to the parent feature's `requirements/` directory
2. List all `R-####-slug/` directories at the same level
3. Get each sibling's title and status with `read-many` (as in Step 3)

### For a Feature (nested)
1. Go to the parent feature's directory
2. List all `F-####-slug/` subdirectories at the same level
3. Get each sibling's title and status with `read-many` (as in Step 3)

### For a Feature (top-level)
1. If the feature has `goals`, find other features contributing to the same goals
2. These are strategic siblings — they share the same business objective

## Step 5: Check Change Requests

For any entity, check for active change requests:

1. Look for `change-requests/` directory inside the entity's directory
2. Get each CR's status and change type with `read-many` (`lifecycle.status`, `decoded.changeType`, `zone`), or `query.mjs --type change-request --full`, which hides finished CRs
3. Leave out finished CRs (`zone: finished-cr`: merged, closed, or under a legacy `_archived/`)
4. Highlight open CRs (draft up to under-test): these affect the entity's future

Active CR statuses that matter:
- `draft` / `review` — proposed changes, not yet actionable
- `approved` — approved change, should be implemented
- `in-development` / `under-test` — change in progress

## Step 6: Assess Status Context

Map the entity's status to its implications:

| Status | Editable? | Implications |
|--------|-----------|-------------|
| `draft` | Yes | Work in progress, not ready for review |
| `review` | Yes | Under review, may be sent back to draft |
| `approved` | Yes | Ready for implementation, can still be edited |
| `in-development` | Locked (CR for text changes) | Being implemented; text changes need a CR, new behaviour a draft child |
| `under-test` | Locked (CR for text changes) | Implementation done, testing in progress |
| `released` | Locked (CR for text changes) | Shipped, production use |
| `deprecated` | Frozen | End of life, no edits or CRs; reactivation to draft only on the user's explicit instruction |

Cross-reference with children:
- If parent is `released` but has `approved` children → there's planned work remaining
- Parent and child statuses are independent (children may lead or lag); never infer one from the other.
- If entity has `approved` CRs → changes are planned

## Step 7: Check for Mission/Vision Context

If the question relates to strategic alignment or "why does this exist":
1. Check for `mission.md` in the speclan root
2. Read the mission to connect the entity to the project's purpose
3. Show how Goal → Feature → Requirement traces back to the mission

## Depth Guidelines

Not every question requires full depth. Calibrate based on the question:

| Question Type | Depth |
|---------------|-------|
| "What is R-0311?" | Entity + parent feature + goal + status + siblings |
| "Tell me about F-1049" | Entity + goals + children summary + active CRs |
| "What contributes to G-292?" | Goal + all contributor features + their statuses |
| "What's approved?" | Query all approved, group by parent, show counts |
| "Children of F-1049" | Direct children with status, one level deep |
| "Status of the pet status feature" | Feature + all descendants' statuses as tree |
| "What's blocking F-1807?" | Feature + unapproved/in-dev children + active CRs |

## Output Format: Entity Tree Visualization

When showing hierarchical relationships, use indented tree format with status badges:

```
G-292 Run the Store Efficiently [approved]
  F-1049 Pet Management [released]
    F-1807 Pet Status [released]
      F-1840 Adoption [released]
      F-1862 Quarantine [released]
      R-xxxx Some Requirement [approved]
    F-1911 Pet Search [in-dev]
      ...
```

This gives the user an instant visual map of where things stand.

## Output Format: Single Entity Context Card

For focused questions about a single entity:

```
## R-0311 Lateral March Edge Reversal [approved]

**Type:** Requirement | **Owner:** dana@example.com | **Updated:** 2026-02-19

**Hierarchy:**
  G-100 Keep Players Engaged
    → F-0471 Core Gameplay
      → F-0492 Alien Grid Movement
        → **R-0311 Lateral March Edge Reversal** ← you are here

**Description:** [concise summary of spec content]

**Siblings** (other requirements under F-0492):
- R-0312 Descent After Reversal [in-development]
- R-0315 Speed Increase Per Wave [approved]

**Change Requests:** None active

**Status Notes:** Approved and ready for implementation. Parent feature F-0492 is in-development.
```
