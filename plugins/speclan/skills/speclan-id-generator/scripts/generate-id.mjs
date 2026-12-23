#!/usr/bin/env node
import { createRequire as __createRequire } from "module"; const require = __createRequire(import.meta.url);

// apps/speclan-cli/src/generate-id/index.ts
import { existsSync } from "node:fs";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";

// libs/util/dist/lib/id.js
import { randomUUID } from "node:crypto";

// libs/util/dist/lib/result.js
function ok(value) {
  return { ok: true, value };
}
function err(error) {
  return { ok: false, error };
}

// libs/util/dist/lib/id.js
var ID_PATTERNS = {
  goal: /^G-\d{3}$/,
  feature: /^F-\d{4}$/,
  requirement: /^R-\d{4}$/,
  scenario: /^S-\d{4}$/,
  acceptanceCriterion: /^AC-\d{4}$/,
  test: /^T-\d{4}$/,
  template: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  changeRequest: /^CR-\d{4}$/
};
var ID_FORMAT_REGISTRY = {
  goal: { prefix: "G-", digits: 3, maxValue: 999, pattern: ID_PATTERNS.goal },
  feature: { prefix: "F-", digits: 4, maxValue: 9999, pattern: ID_PATTERNS.feature },
  requirement: { prefix: "R-", digits: 4, maxValue: 9999, pattern: ID_PATTERNS.requirement },
  scenario: { prefix: "S-", digits: 4, maxValue: 9999, pattern: ID_PATTERNS.scenario },
  acceptanceCriterion: { prefix: "AC-", digits: 4, maxValue: 9999, pattern: ID_PATTERNS.acceptanceCriterion },
  test: { prefix: "T-", digits: 4, maxValue: 9999, pattern: ID_PATTERNS.test },
  changeRequest: { prefix: "CR-", digits: 4, maxValue: 9999, pattern: ID_PATTERNS.changeRequest }
};
var MAX_GENERATION_ATTEMPTS = 1e3;
// Each new ID sits an arbitrary gap above the last sibling, in the range of
// ~50 (uniform 5..95). Gaps leave room for later mid-priority inserts and
// avoid the near-consecutive runs (F-0012, F-0013, F-0014, ...) a fixed
// pick-within-window strategy produces.
var MIN_ID_GAP = 5;
var MAX_ID_GAP = 95;
function generateEndBiasedId(lastSiblingId, maxValue, existingIds, digits) {
  let base = lastSiblingId !== null ? lastSiblingId : 0;
  while (base <= maxValue) {
    const gap = MIN_ID_GAP + Math.floor(Math.random() * (MAX_ID_GAP - MIN_ID_GAP + 1));
    const candidate = base + gap;
    if (candidate > maxValue) {
      // Past the end of the ID space: stop the end-biased walk and let the
      // caller fall back to a completely random, collision-checked id drawn
      // from anywhere in the allowed range [0, maxValue].
      return null;
    }
    const idStr = String(candidate).padStart(digits, "0");
    if (!existingIds.has(idStr)) {
      return idStr;
    }
    base = candidate;
  }
  return null;
}
function generateRandomNumericId(config, existingIds, context) {
  const { digits, maxValue } = config;
  const maxPossible = maxValue + 1;
  if (existingIds.size >= maxPossible) {
    return null;
  }
  if (context !== void 0) {
    const endBiasedResult = generateEndBiasedId(context.lastSiblingId ?? null, maxValue, existingIds, digits);
    if (endBiasedResult !== null) {
      return endBiasedResult;
    }
  }
  for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
    const uuid = randomUUID().replace(/-/g, "");
    const num = parseInt(uuid.slice(-8), 16) % maxPossible;
    const id = String(num).padStart(digits, "0");
    if (!existingIds.has(id)) {
      return id;
    }
  }
  return null;
}
function generateGoalId(existingIds, context) {
  const config = ID_FORMAT_REGISTRY.goal;
  const numericExisting = new Set([...existingIds].map((id) => id.slice(config.prefix.length)));
  const numericPart = generateRandomNumericId(config, numericExisting, context);
  if (numericPart === null) {
    return err({
      code: "EXHAUSTED",
      message: `All ${config.maxValue + 1} Goal IDs are in use`,
      entityType: "goal",
      attempts: MAX_GENERATION_ATTEMPTS
    });
  }
  return ok(`${config.prefix}${numericPart}`);
}
function generateFeatureId(existingIds, context) {
  const config = ID_FORMAT_REGISTRY.feature;
  const numericExisting = new Set([...existingIds].map((id) => id.slice(config.prefix.length)));
  const numericPart = generateRandomNumericId(config, numericExisting, context);
  if (numericPart === null) {
    return err({
      code: "EXHAUSTED",
      message: `All ${config.maxValue + 1} Feature IDs are in use`,
      entityType: "feature",
      attempts: MAX_GENERATION_ATTEMPTS
    });
  }
  return ok(`${config.prefix}${numericPart}`);
}
function generateRequirementId(existingIds, context) {
  const config = ID_FORMAT_REGISTRY.requirement;
  const numericExisting = new Set([...existingIds].map((id) => id.slice(config.prefix.length)));
  const numericPart = generateRandomNumericId(config, numericExisting, context);
  if (numericPart === null) {
    return err({
      code: "EXHAUSTED",
      message: `All ${config.maxValue + 1} Requirement IDs are in use`,
      entityType: "requirement",
      attempts: MAX_GENERATION_ATTEMPTS
    });
  }
  return ok(`${config.prefix}${numericPart}`);
}
function generateRandomChangeRequestId(existingIds, context) {
  const config = ID_FORMAT_REGISTRY.changeRequest;
  const numericExisting = new Set([...existingIds].map((id) => id.slice(config.prefix.length)));
  const numericPart = generateRandomNumericId(config, numericExisting, context);
  if (numericPart === null) {
    return err({
      code: "EXHAUSTED",
      message: `All ${config.maxValue + 1} Change Request IDs are in use`,
      entityType: "changeRequest",
      attempts: MAX_GENERATION_ATTEMPTS
    });
  }
  return ok(`${config.prefix}${numericPart}`);
}

// libs/util/dist/lib/logger.js
var LogLevel = {
  TRACE: 0,
  DEBUG: 1,
  INFO: 2,
  WARN: 3,
  ERROR: 4
};
var LOG_LEVEL_NAMES = {
  [LogLevel.TRACE]: "TRACE",
  [LogLevel.DEBUG]: "DEBUG",
  [LogLevel.INFO]: "INFO",
  [LogLevel.WARN]: "WARN",
  [LogLevel.ERROR]: "ERROR"
};

// apps/speclan-cli/src/shared/output.ts
function success(data) {
  return { ok: true, data };
}
function fail(error, message, context) {
  return context ? { ok: false, error, message, context } : { ok: false, error, message };
}
function output(result) {
  process.stdout.write(JSON.stringify(result) + "\n");
  process.exit(result.ok ? 0 : 1);
}

// apps/speclan-cli/src/generate-id/index.ts
var SUPPORTED_TYPES = {
  goal: "Goal (G-###)",
  feature: "Feature (F-####)",
  requirement: "Requirement (R-####)",
  changeRequest: "Change Request (CR-####)"
};
var KEBAB_ALIASES = {
  "change-request": "changeRequest"
};
var PARENT_CONFIG = {
  feature: { validParentTypes: ["feature"], siblingSubdir: null, siblingPattern: /^(F-\d{4})-/ },
  requirement: { validParentTypes: ["feature"], siblingSubdir: "requirements", siblingPattern: /^(R-\d{4})-/ },
  changeRequest: {
    validParentTypes: ["feature", "requirement", "goal"],
    siblingSubdir: "change-requests",
    siblingPattern: /^(CR-\d{4})-/
  }
};
function getFlag(args, flag) {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) {
    return void 0;
  }
  return args[idx + 1];
}
function resolveEntityType(raw) {
  const lower = raw.toLowerCase();
  if (lower in SUPPORTED_TYPES) {
    return lower;
  }
  if (lower in KEBAB_ALIASES) {
    return KEBAB_ALIASES[lower];
  }
  for (const key of Object.keys(SUPPORTED_TYPES)) {
    if (key.toLowerCase() === lower) {
      return key;
    }
  }
  return void 0;
}
function findSpeclanRoot(startDir) {
  let dir = resolve(startDir);
  const root = resolve("/");
  while (dir !== root) {
    const candidate = join(dir, "speclan");
    if (existsSync(candidate) && (existsSync(join(candidate, "goals")) || existsSync(join(candidate, "features")))) {
      return candidate;
    }
    const parent = resolve(dir, "..");
    if (parent === dir)
      break;
    dir = parent;
  }
  return void 0;
}
async function safeReaddir(dir) {
  if (!existsSync(dir))
    return [];
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}
// A directory entry may be a symlink to a directory - spec trees are commonly
// assembled from submodules that way - and entry.isDirectory() is false for
// those, so follow the link before deciding.
async function isDirEntry(entry, fullPath) {
  if (entry.isDirectory())
    return true;
  if (!entry.isSymbolicLink())
    return false;
  try {
    return (await stat(fullPath)).isDirectory();
  } catch {
    return false;
  }
}
// Subdirectories the scanners walk explicitly; never treated as a grouping
// container (see isContainerDir).
var STRUCTURAL_DIRS = /* @__PURE__ */ new Set(["requirements", "change-requests"]);
var MAX_SCAN_DEPTH = 16;
// Anything that is a directory but is not itself a named entity and is not a
// structural directory is a grouping container - `_archived` is the common
// case - and the entities inside it are still real, still hold IDs, and must
// be scanned. Skipping them hands out IDs that are already in use.
function isContainerDir(name, pattern) {
  return !STRUCTURAL_DIRS.has(name) && !pattern.test(name);
}
async function scanSpecDirectory(speclanRoot) {
  const entities = [];
  async function scanGoalDir(dir, depth) {
    for (const entry of await safeReaddir(dir)) {
      const goalPath = join(dir, entry.name);
      const isDir = await isDirEntry(entry, goalPath);
      const match = entry.name.match(/^(G-\d{3})-/);
      if (match) {
        entities.push({
          id: match[1],
          type: "goal",
          absolutePath: isDir ? join(goalPath, `${entry.name}.md`) : goalPath
        });
        if (isDir)
          await scanCRDir(goalPath);
        continue;
      }
      if (isDir && depth < MAX_SCAN_DEPTH && isContainerDir(entry.name, /^G-\d{3}-/))
        await scanGoalDir(goalPath, depth + 1);
    }
  }
  async function scanFeatureDir(dir, depth = 0) {
    for (const entry of await safeReaddir(dir)) {
      const featureDir = join(dir, entry.name);
      if (!await isDirEntry(entry, featureDir))
        continue;
      const match = entry.name.match(/^(F-\d{4})-/);
      if (!match) {
        if (depth < MAX_SCAN_DEPTH && isContainerDir(entry.name, /^F-\d{4}-/))
          await scanFeatureDir(featureDir, depth + 1);
        continue;
      }
      entities.push({
        id: match[1],
        type: "feature",
        absolutePath: join(featureDir, `${entry.name}.md`)
      });
      await scanFeatureDir(featureDir, depth);
      await scanRequirementDir(join(featureDir, "requirements"), 0);
      await scanCRDir(featureDir);
    }
  }
  async function scanRequirementDir(dir, depth) {
    for (const reqEntry of await safeReaddir(dir)) {
      const reqDir = join(dir, reqEntry.name);
      if (!await isDirEntry(reqEntry, reqDir))
        continue;
      const reqMatch = reqEntry.name.match(/^(R-\d{4})-/);
      if (!reqMatch) {
        if (depth < MAX_SCAN_DEPTH && isContainerDir(reqEntry.name, /^R-\d{4}-/))
          await scanRequirementDir(reqDir, depth + 1);
        continue;
      }
      entities.push({
        id: reqMatch[1],
        type: "requirement",
        absolutePath: join(reqDir, `${reqEntry.name}.md`)
      });
      await scanCRDir(reqDir);
    }
  }
  async function scanCRDir(parentDir) {
    await collectCRs(join(parentDir, "change-requests"), 0);
  }
  async function collectCRs(dir, depth) {
    for (const entry of await safeReaddir(dir)) {
      const crPath = join(dir, entry.name);
      const isDir = await isDirEntry(entry, crPath);
      const match = entry.name.match(/^(CR-\d{4})-/);
      if (match) {
        entities.push({
          id: match[1],
          type: "changeRequest",
          absolutePath: isDir ? join(crPath, `${entry.name}.md`) : crPath
        });
        continue;
      }
      if (isDir && depth < MAX_SCAN_DEPTH && isContainerDir(entry.name, /^CR-\d{4}-/))
        await collectCRs(crPath, depth + 1);
    }
  }
  await scanGoalDir(join(speclanRoot, "goals"), 0);
  await scanFeatureDir(join(speclanRoot, "features"));
  return entities;
}
// Independent, structure-agnostic sweep of every ID in use anywhere under the
// speclan root, including hidden directories and any layout the structural
// scan above does not model. The structural scan answers "where does this
// entity live"; this answers the only question collision checking asks:
// "is this ID taken". IDs are read from frontmatter, so a file that is
// misnamed or parked in an unexpected directory still reserves its ID.
// Frontmatter values turn up quoted ("CR-0036"), single-quoted, padded, or
// with a trailing comment. An ID that one of these spellings hides is an ID
// the generator will hand out twice, so accept them all.
var ID_PREFIX_TYPE = [
  ["CR-", "changeRequest", /^id:\s*["']?(CR-\d{4})["']?\s*(?:#.*)?$/m],
  ["G-", "goal", /^id:\s*["']?(G-\d{3})["']?\s*(?:#.*)?$/m],
  ["F-", "feature", /^id:\s*["']?(F-\d{4})["']?\s*(?:#.*)?$/m],
  ["R-", "requirement", /^id:\s*["']?(R-\d{4})["']?\s*(?:#.*)?$/m]
];
var NAME_ID_PATTERN = /^(G-\d{3}|F-\d{4}|R-\d{4}|CR-\d{4})(?:-|\.md$)/;
function idTypeOf(id) {
  for (const [prefix, type] of ID_PREFIX_TYPE) {
    if (id.startsWith(prefix))
      return type;
  }
  return void 0;
}
function addId(map, id) {
  const type = idTypeOf(id);
  if (!type)
    return;
  let set = map.get(type);
  if (!set) {
    set = /* @__PURE__ */ new Set();
    map.set(type, set);
  }
  set.add(id);
}
async function collectAllIds(speclanRoot) {
  const found = /* @__PURE__ */ new Map();
  const visited = /* @__PURE__ */ new Set();
  async function walk(dir, depth) {
    if (depth > MAX_SCAN_DEPTH)
      return;
    let realDir;
    try {
      realDir = await realpath(dir);
    } catch {
      return;
    }
    if (visited.has(realDir))
      return;
    visited.add(realDir);
    for (const entry of await safeReaddir(dir)) {
      const full = join(dir, entry.name);
      if (await isDirEntry(entry, full)) {
        if (entry.name === ".git" || entry.name === "node_modules")
          continue;
        const nameMatch = entry.name.match(NAME_ID_PATTERN);
        if (nameMatch)
          addId(found, nameMatch[1]);
        await walk(full, depth + 1);
        continue;
      }
      if (!entry.name.endsWith(".md"))
        continue;
      const nameMatch = entry.name.match(NAME_ID_PATTERN);
      if (nameMatch)
        addId(found, nameMatch[1]);
      let text;
      try {
        text = await readFile(full, "utf8");
      } catch {
        continue;
      }
      const head = text.slice(0, 2048);
      for (const [, , pattern] of ID_PREFIX_TYPE) {
        const fmMatch = head.match(pattern);
        if (fmMatch)
          addId(found, fmMatch[1]);
      }
    }
  }
  await walk(speclanRoot, 0);
  return found;
}
// The collision set is the union of the entities the structural scan placed
// and every ID the tree sweep found, so an entity the structural scan cannot
// place (archived, hidden, oddly named) still blocks its ID.
function collectExistingIds(entities, entityType, reservedIds) {
  const existing = new Set(reservedIds ?? []);
  for (const entity of entities) {
    if (entity.type === entityType)
      existing.add(entity.id);
  }
  return existing;
}
function generateId(entityType, entities, context, reservedIds) {
  const existing = collectExistingIds(entities, entityType, reservedIds);
  switch (entityType) {
    case "goal": {
      const result = generateGoalId(existing, context);
      return result.ok ? result.value : void 0;
    }
    case "feature": {
      const result = generateFeatureId(existing, context);
      return result.ok ? result.value : void 0;
    }
    case "requirement": {
      const result = generateRequirementId(existing, context);
      return result.ok ? result.value : void 0;
    }
    case "changeRequest": {
      const result = generateRandomChangeRequestId(existing, context);
      return result.ok ? result.value : void 0;
    }
    default:
      return void 0;
  }
}
function buildGenerationContext(siblingIds, prefix) {
  let maxId;
  for (const id of siblingIds) {
    if (id.startsWith(prefix)) {
      const num = parseInt(id.slice(prefix.length), 10);
      if (!isNaN(num) && (maxId === void 0 || num > maxId)) {
        maxId = num;
      }
    }
  }
  return { lastSiblingId: maxId };
}
var TYPE_PREFIX = {
  goal: "G-",
  feature: "F-",
  requirement: "R-",
  changeRequest: "CR-"
};
// A sibling is on disk either as a directory (`R-0015-i18n/`) or as a flat file
// (`CR-0072-add-role.md`) - CRs in particular are usually files - so identity
// comes from the name pattern, not from the entry kind. `excludeId` drops the
// parent's own `F-XXXX-name.md`, which sits alongside its child features and
// would otherwise be read as the highest sibling and drag the anchor to the
// parent's own number.
async function scanSiblingIds(directory, pattern, excludeId, depth = 0) {
  const ids = [];
  for (const entry of await safeReaddir(directory)) {
    const full = join(directory, entry.name);
    const match = entry.name.match(pattern);
    if (match) {
      if (match[1] !== excludeId)
        ids.push(match[1]);
      continue;
    }
    if (!await isDirEntry(entry, full))
      continue;
    // Archived siblings are still siblings: without them the end-biased anchor
    // drops to the bottom of the ID range, which is exactly where archived IDs
    // are densest.
    if (depth < MAX_SCAN_DEPTH && isContainerDir(entry.name, pattern))
      ids.push(...await scanSiblingIds(full, pattern, excludeId, depth + 1));
  }
  return ids;
}
function printHelp() {
  return output(
    success({
      name: "generate-id",
      version: "0.1.0",
      usage: "node generate-id.js --type <entityType> [options]",
      description: "Generate unique SPECLAN entity IDs",
      options: [
        "--type <type>        Entity type (required)",
        "--parent <id>        Parent entity ID for end-biased generation (optional)",
        "--count <n>          Number of IDs to generate (default: 1)",
        "--speclan-root <path> Override speclan directory location",
        "--raw                Print generated IDs one per line instead of JSON",
        "--help               Show this help message"
      ],
      supportedTypes: Object.entries(SUPPORTED_TYPES).map(([key, desc]) => `${key}: ${desc}`)
    })
  );
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help")) {
    printHelp();
  }
  const rawType = getFlag(args, "--type");
  if (!rawType) {
    output(
      fail("MISSING_TYPE", "The --type parameter is required", {
        usage: "node generate-id.js --type <entityType>",
        supportedTypes: Object.keys(SUPPORTED_TYPES)
      })
    );
  }
  const entityType = resolveEntityType(rawType);
  if (!entityType) {
    output(
      fail("INVALID_TYPE", `Unknown entity type: ${rawType}`, {
        provided: rawType,
        supportedTypes: Object.keys(SUPPORTED_TYPES),
        kebabAliases: Object.keys(KEBAB_ALIASES)
      })
    );
  }
  const rawCount = getFlag(args, "--count");
  const count = rawCount ? parseInt(rawCount, 10) : 1;
  if (isNaN(count) || count < 1 || count > 100) {
    output(
      fail("INVALID_COUNT", `Invalid count: ${rawCount}. Must be an integer between 1 and 100`, {
        provided: rawCount
      })
    );
  }
  const explicitRoot = getFlag(args, "--speclan-root");
  const speclanRoot = explicitRoot ? resolve(explicitRoot) : findSpeclanRoot(process.cwd());
  if (!speclanRoot) {
    output(
      fail(
        "SPECLAN_ROOT_NOT_FOUND",
        "Could not find speclan directory. Use --speclan-root to specify the path.",
        { searchedFrom: process.cwd() }
      )
    );
  }
  const parentId = getFlag(args, "--parent");
  const entities = await scanSpecDirectory(speclanRoot);
  const idsInUse = await collectAllIds(speclanRoot);
  const reservedIds = idsInUse.get(entityType);
  let context;
  if (parentId) {
    const config = PARENT_CONFIG[entityType];
    if (!config) {
      output(
        fail("INVALID_PARENT", `Entity type '${entityType}' does not support --parent`, {
          type: entityType,
          parentId
        })
      );
    }
    const parentEntity = entities.find((e) => e.id === parentId);
    if (!parentEntity) {
      output(
        fail("PARENT_NOT_FOUND", `Parent entity not found: ${parentId}`, {
          parentId
        })
      );
    }
    if (!config.validParentTypes.includes(parentEntity.type)) {
      output(
        fail("INVALID_PARENT", `Cannot create ${entityType} under ${parentEntity.type} '${parentId}'. Valid parent types: ${config.validParentTypes.join(", ")}`, {
          type: entityType,
          parentId,
          parentType: parentEntity.type,
          validParentTypes: config.validParentTypes
        })
      );
    }
    const parentDir = dirname(parentEntity.absolutePath);
    const siblingDir = config.siblingSubdir ? join(parentDir, config.siblingSubdir) : parentDir;
    // scanSiblingIds descends into grouping containers such as `_archived/`, so
    // archived siblings already anchor the end-biased ordering.
    const siblingIds = await scanSiblingIds(siblingDir, config.siblingPattern, parentId);
    const prefix = TYPE_PREFIX[entityType];
    context = prefix ? buildGenerationContext(siblingIds, prefix) : void 0;
  } else {
    const prefix = TYPE_PREFIX[entityType];
    if (prefix) {
      const sameTypeIds = entities.filter((e) => e.type === entityType).map((e) => e.id);
      context = buildGenerationContext(sameTypeIds, prefix);
    }
  }
  const ids = [];
  const generated = /* @__PURE__ */ new Set();
  for (let i = 0; i < count; i++) {
    const MAX_RETRIES = 10;
    let id;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const result = generateId(entityType, entities, context, reservedIds);
      if (!result) {
        output(
          fail("ID_GENERATION_FAILED", `Failed to generate ${entityType} ID (ID space may be exhausted)`, {
            type: entityType,
            generatedSoFar: ids
          })
        );
      }
      if (!generated.has(result)) {
        id = result;
        break;
      }
    }
    if (!id) {
      output(
        fail("ID_GENERATION_FAILED", `Could not generate a unique ID after ${MAX_RETRIES} attempts (batch collision)`, {
          type: entityType,
          generatedSoFar: ids
        })
      );
      return;
    }
    generated.add(id);
    ids.push(id);
    // Chain the batch: the new ID becomes the anchor for the next one, so
    // every ID in a --count batch keeps the same arbitrary gap as singles
    // instead of packing densely above the original last sibling.
    entities.push({ id, type: entityType, absolutePath: "" });
    const prefix = TYPE_PREFIX[entityType];
    if (prefix && id.startsWith(prefix)) {
      const num = parseInt(id.slice(prefix.length), 10);
      if (!isNaN(num)) {
        if (context === void 0) {
          context = { lastSiblingId: num };
        } else if (context.lastSiblingId === void 0 || context.lastSiblingId === null || num > context.lastSiblingId) {
          context.lastSiblingId = num;
        }
      }
    }
  }
  // Minting an ID that is already in use is the one failure this tool exists to
  // prevent, and it is silent: the file writes fine and the duplicate only
  // surfaces later. Re-sweep the tree and refuse to hand back a taken ID.
  const verifySweep = await collectAllIds(speclanRoot);
  const taken = verifySweep.get(entityType);
  if (taken) {
    const collisions = ids.filter((id) => taken.has(id));
    if (collisions.length > 0) {
      output(
        fail("ID_COLLISION_DETECTED", `Generated ${entityType} ID(s) already in use: ${collisions.join(", ")}`, {
          type: entityType,
          collisions,
          generated: ids,
          speclanRoot,
          hint: "The ID scan missed these IDs on disk. Re-run to get fresh IDs and report the tree layout that hid them."
        })
      );
      return;
    }
  }
  if (args.includes("--raw")) {
    process.stdout.write(ids.join("\n") + "\n");
    process.exit(0);
  }
  output(success({ type: entityType, ids }));
}
main().catch((error) => {
  if (error instanceof Error && error.message.startsWith("process.exit(")) {
    return;
  }
  output(
    fail("UNEXPECTED_ERROR", error instanceof Error ? error.message : String(error))
  );
});
//# sourceMappingURL=generate-id.js.map
