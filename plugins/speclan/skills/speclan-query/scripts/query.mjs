#!/usr/bin/env node
//
// SPECLAN Query Script
// Query SPECLAN entities with flexible filtering and JSON output
//
// Usage: node query.mjs [OPTIONS] [speclan-dir]
//
// Entity naming: {G|F|R|CR|S|AC|T}-{ID}-{slug}
// The filename/dirname is the source of truth for ID and slug.
//
// Exit codes: 0 = success, 1 = error

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { basename, join } from "node:path";
import { treeState, readMany, lifecycleOf } from "../../../scripts/lib/spec-tree.mjs";

const DEFAULT_SPECLAN_DIR = "./speclan";

const USAGE = `Usage: query.mjs [OPTIONS] [speclan-dir]

Query SPECLAN entities with flexible filtering and JSON output.

Options:
  -t, --type TYPE              Entity type to query (required)
                               Values: goal, feature, requirement, change-request, all
  -s, --filter-status STATUS   Filter by status (reads frontmatter)
                               Values: draft, review, approved, in-development,
                                       under-test, released, deprecated
  -i, --filter-id ID           Filter by entity ID (e.g., F-1234, R-5678)
  -p, --parent ID              Filter by parent ID (e.g., F-1234)
  -f, --full                   Include title and status in output (reads frontmatter)
      --include-finished       Also list finished change requests (status released
                               = merged, or deprecated = abandoned; legacy trees:
                               also those under _archived/). Hidden by default.
                               --filter-status released|deprecated and
                               --filter-id imply it.
  -h, --help                   Show this help

Arguments:
  speclan-dir                  Path to speclan directory (default: ./speclan)

Output:
  JSON array of entities to stdout

Examples:
  query.mjs --type feature
  query.mjs --type feature --full
  query.mjs --type feature --filter-status approved
  query.mjs --type requirement --parent F-1049
  query.mjs --type feature --filter-id F-1234 --full
  query.mjs --type all ./speclan
  query.mjs --type change-request --include-finished --full
`;

function usage() {
  process.stdout.write(USAGE);
  process.exit(1);
}

// Options
let entityType = "";
let filterStatus = "";
let filterId = "";
let parentId = "";
let fullMode = false;
let includeFinished = false;
let speclanDir = "";

function parseArgs(argv) {
  const needsValue = (flag, value) => {
    if (value === undefined || value.startsWith("-")) {
      process.stderr.write(`ERROR: ${flag} requires an argument\n`);
      usage();
    }
    return value;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "-t":
      case "--type":
        entityType = needsValue(arg, argv[++i]);
        break;
      case "-s":
      case "--filter-status":
        filterStatus = needsValue(arg, argv[++i]);
        break;
      case "-i":
      case "--filter-id":
        filterId = needsValue(arg, argv[++i]);
        break;
      case "-p":
      case "--parent":
        parentId = needsValue(arg, argv[++i]);
        break;
      case "-f":
      case "--full":
        fullMode = true;
        break;
      case "--include-finished":
        includeFinished = true;
        break;
      case "-h":
      case "--help":
        usage();
        break;
      default:
        if (arg.startsWith("-")) {
          process.stderr.write(`ERROR: Unknown option: ${arg}\n`);
          usage();
        }
        if (speclanDir) {
          process.stderr.write("ERROR: Multiple speclan-dir arguments provided\n");
          usage();
        }
        speclanDir = arg;
    }
  }

  if (!speclanDir) speclanDir = DEFAULT_SPECLAN_DIR;

  if (!entityType) {
    process.stderr.write("ERROR: --type is required\n");
    usage();
  }
}

// Entity type -> { pattern, subdir }
const ENTITY_CONFIG = {
  goal: { pattern: "G-*.md", subdir: "goals" },
  feature: { pattern: "F-*.md", subdir: "features" },
  requirement: { pattern: "R-*.md", subdir: "features" },
  "change-request": { pattern: "CR-*.md", subdir: "." },
};

// "G-*.md" style glob: prefix before "*", suffix after it
function matchesPattern(name, pattern) {
  const star = pattern.indexOf("*");
  if (star === -1) return name === pattern;
  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  return (
    name.length >= prefix.length + suffix.length &&
    name.startsWith(prefix) &&
    name.endsWith(suffix)
  );
}

// Recursively collect files matching pattern (follows symlinked directories)
function findFiles(dir, pattern) {
  const results = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    let isDir = entry.isDirectory();
    let isFile = entry.isFile();
    if (entry.isSymbolicLink()) {
      try {
        const st = statSync(path);
        isDir = st.isDirectory();
        isFile = st.isFile();
      } catch {
        continue;
      }
    }
    if (isDir) {
      results.push(...findFiles(path, pattern));
    } else if (isFile && matchesPattern(entry.name, pattern)) {
      results.push(path);
    }
  }
  return results;
}

// Parse filename to extract ID and slug
// /path/to/F-1234-my-feature.md -> { id: "F-1234", slug: "my-feature" }
function parseFilename(file) {
  const name = basename(file, ".md");
  let m = name.match(/^([A-Z]+-[0-9]+)-(.+)$/);
  if (m) return { id: m[1], slug: m[2] };
  m = name.match(/^([A-Z]+-[0-9]+)$/);
  if (m) return { id: m[1], slug: "" };
  return null;
}

// Extract a field value from YAML frontmatter (between --- delimiters)
function getFrontmatterField(file, field) {
  let content;
  try {
    content = readFileSync(file, "utf8");
  } catch {
    return "";
  }
  let inFm = false;
  for (const line of content.split("\n")) {
    if (line === "---") {
      if (inFm) break;
      inFm = true;
      continue;
    }
    if (inFm && line.startsWith(`${field}:`)) {
      return line
        .slice(field.length + 1)
        .replace(/^[ ]*/, "")
        .replace(/^["']|["']$/g, "");
    }
  }
  return "";
}

// Check if entity has specific parent
// Checks: file path (structural parent), feature, requirement, parentId, goals array
function hasParent(file, pid) {
  if (file.includes(`/${pid}-`)) return true;

  let content;
  try {
    content = readFileSync(file, "utf8");
  } catch {
    return false;
  }
  const lines = content.split("\n");
  const direct = [
    `feature: ${pid}`,
    `feature: "${pid}"`,
    `requirement: ${pid}`,
    `requirement: "${pid}"`,
    `parentId: ${pid}`,
    `parentId: "${pid}"`,
    `  - ${pid}`,
    `  - "${pid}"`,
  ];
  return lines.some((line) => direct.includes(line));
}

// OKF trees: the same parent test on the product's decoded record (canonical
// keys) instead of raw lines — x-speclan-parent-id, x-speclan-goals and the
// other lists decode to parentId, goals, …; unprefixed keys such as `feature`
// are kept as they are.
function hasParentDecoded(file, rec, pid) {
  if (file.includes(`/${pid}-`)) return true;
  const d = rec?.decoded;
  if (!d) return false;
  if (d.parentId === pid || d.feature === pid || d.requirement === pid) return true;
  return ["goals", "features", "requirements", "contributors"].some((k) => Array.isArray(d[k]) && d[k].includes(pid));
}

// Finished change requests (change-requests.md, Archive): merged = released,
// abandoned = deprecated; the retired legacy merged/closed mean the same.
// Tools hide them by default, in both formats (an OKF CR never moves to
// _archived/, so only its status tells it is finished).
const FINISHED_CR_STATUSES = new Set(["released", "deprecated", "merged", "closed"]);
// Set in main(): whether finished CRs are hidden, and whether the tree's
// format could be read (if not, CR status cannot be trusted and nothing is hidden).
let hideFinished = true;
let formatKnown = true;

// Set in main(): true when the tree is OKF, so frontmatter is read through the
// product's decoder in one batch. Legacy trees keep the line-based reads, so
// their output stays byte-identical.
let okfMode = false;

// Build a JSON entry for an entity (key order: id, slug, type, path, title, status)
function buildEntry(id, slug, etype, path, title, status) {
  const entry = { id, slug, type: etype, path };
  if (title) entry.title = title;
  if (status) entry.status = status;
  return entry;
}

// Query a single entity type, returning an array of entries
function querySingleType(etype, sdir) {
  const config = ENTITY_CONFIG[etype];
  if (!config) {
    process.stderr.write(`ERROR: Invalid entity type: ${etype}\n`);
    process.stderr.write(
      "Valid types: goal, feature, requirement, change-request, all\n"
    );
    process.exit(1);
  }

  const searchPath = config.subdir === "." ? sdir : join(sdir, config.subdir);
  if (!existsSync(searchPath)) return [];

  const files = findFiles(searchPath, config.pattern).sort();
  const needsFrontmatter = fullMode || filterStatus !== "" || parentId !== "";
  const isCr = etype === "change-request";
  // Finished CRs are filtered by status even for a plain listing; the status
  // only appears in the output when a frontmatter flag asked for it.
  const filterFinished = isCr && hideFinished && formatKnown;
  const needsStatus = needsFrontmatter || filterFinished;
  // Legacy finished CRs sit in change-requests/_archived/; listed only on request.
  const skipped = (f) => f.includes("/templates/") || (f.includes("/_archived/") && !(isCr && !hideFinished));
  const entries = [];

  let records = null;
  if (okfMode && needsStatus) {
    const wanted = files.filter((f) => {
      if (skipped(f)) return false;
      const p = parseFilename(f);
      return p && (!filterId || p.id === filterId);
    });
    records = readMany(wanted);
  }

  for (const file of files) {
    // Skip template and archived files (archived CRs: see --include-finished)
    if (skipped(file)) continue;

    const parsed = parseFilename(file);
    if (!parsed) continue;
    const { id, slug } = parsed;

    // Apply ID filter (fast, before frontmatter reads)
    if (filterId && id !== filterId) continue;

    let title = "";
    let status = "";
    if (needsStatus && records) {
      const rec = records.get(file);
      status = lifecycleOf(rec);

      if (filterFinished && FINISHED_CR_STATUSES.has(status)) continue;
      if (filterStatus && status !== filterStatus) continue;
      if (parentId && !hasParentDecoded(file, rec, parentId)) continue;
      if (fullMode) title = rec?.decoded?.title ?? "";
    } else if (needsStatus) {
      status = getFrontmatterField(file, "status");

      if (filterFinished && FINISHED_CR_STATUSES.has(status)) continue;
      if (filterStatus && status !== filterStatus) continue;
      if (parentId && !hasParent(file, parentId)) continue;
      if (fullMode) title = getFrontmatterField(file, "title");
    }

    entries.push(buildEntry(id, slug, etype, file, title, needsFrontmatter ? status : ""));
  }

  return entries;
}

function queryEntities(etype, sdir) {
  if (etype === "all") {
    const types = ["goal", "feature", "requirement", "change-request"];
    return types.flatMap((t) => querySingleType(t, sdir));
  }
  return querySingleType(etype, sdir);
}

function main() {
  parseArgs(process.argv.slice(2));

  if (!existsSync(speclanDir) || !statSync(speclanDir).isDirectory()) {
    process.stderr.write(`ERROR: Speclan directory not found: ${speclanDir}\n`);
    process.exit(1);
  }

  // Listing by ID is name-derived and works in every format. Frontmatter
  // reads (--full, --filter-status, --parent) depend on the tree's format:
  // legacy trees use the line-based reads below, OKF trees the product's
  // decoder (status = the lifecycle in x-speclan-status, never the derived
  // `status`). Half-migrated / update-required trees are still listed, with a
  // warning, because their frontmatter is not reliable in either reading.
  // Asking for a finished status by name, or for one ID, lists finished CRs.
  hideFinished = !includeFinished && !FINISHED_CR_STATUSES.has(filterStatus) && filterId === "";
  const frontmatterFlags = fullMode || filterStatus !== "" || parentId !== "";
  const crListing = hideFinished && (entityType === "change-request" || entityType === "all");
  if (!frontmatterFlags && crListing) {
    // A plain listing needs the format only to hide finished CRs. If it
    // cannot be read, list every CR (with a warning) instead of failing.
    const st = treeState(speclanDir);
    if (!st.ok) {
      formatKnown = false;
      process.stderr.write(`WARNING: cannot determine the spec tree format (${st.error}: ${st.message}); finished change requests are not hidden.\n`);
    } else if (st.data.state === "okf") okfMode = true;
  }
  if (frontmatterFlags) {
    const st = treeState(speclanDir);
    if (!st.ok) {
      // Fail closed: reading an OKF tree with the legacy line reader would
      // silently report the derived status as the lifecycle.
      process.stderr.write(`ERROR: cannot determine the spec tree format (${st.error}: ${st.message}); frontmatter reads need it.\n`);
      process.exit(1);
    }
    if (st.data.state === "okf") okfMode = true;
    else if ((st.data.state === "half-migrated" || st.data.state === "update-required")) {
      process.stderr.write(
        `WARNING: the spec tree is in state "${st.data.state}"${st.data.halfMigratedReason ? ` (${st.data.halfMigratedReason})` : ""}. ` +
          `Frontmatter values (status, title, parent links) may be wrong for some files.\n`
      );
    }
  }

  const entries = queryEntities(entityType, speclanDir);

  // JSON array, one compact entry per line (grep-friendly)
  if (entries.length === 0) {
    process.stdout.write("[]\n");
    return;
  }
  const lines = entries.map((e) => `  ${JSON.stringify(e)}`);
  process.stdout.write(`[\n${lines.join(",\n")}\n]\n`);
}

main();
