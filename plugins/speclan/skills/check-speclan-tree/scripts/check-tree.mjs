#!/usr/bin/env node
//
// SPECLAN Tree Consistency Checker
// Scans a speclan/ tree and reports every consistency violation with the rule
// broken, a plain-language explanation, and a fix hint.
//
// Usage: node check-tree.mjs [OPTIONS] [speclan-dir]
//
//   speclan-dir    Path to the speclan directory (default: auto-detect, else ./speclan)
//   --json         Emit a machine-readable JSON report instead of grouped text
//   --strict       Treat warnings as failures (exit 1 if any warnings)
//   -h, --help     Show usage
//
// Exit codes: 0 = clean (no errors; no warnings under --strict), 1 = issues / usage error.
//
// Zero external dependencies — Node built-ins only (matches query.mjs / detect-speclan.mjs).

import { readdirSync, readFileSync, writeFileSync, writeSync, statSync, existsSync } from "node:fs";
import { basename, dirname, join, resolve, relative } from "node:path";
import { findSpeclanRoot, treeState, stateGuidance, readMany } from "../../../scripts/lib/spec-tree.mjs";
import { CANONICAL_TO_OKF, LEGACY_ONLY_KEYS, OKF_TYPE_NAMES, OKF_STATUS_HISTORY_KEY, deriveOkfStatus, entityTypeKeyFromAny } from "../../../scripts/lib/okf-vocabulary.mjs";

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

// Write to a file descriptor synchronously (1 = stdout, 2 = stderr).
//
// `process.stdout.write` is asynchronous when stdout is a pipe: it only queues
// the data, and the `process.exit()` that follows a report discards whatever
// the ~64KB pipe buffer could not accept. On any real tree the report runs to
// hundreds of KB, so `check-tree.mjs --json | jq` silently received truncated,
// unparseable output while the same command redirected to a file was complete.
// Writing to the descriptor directly bypasses the stream and its buffering, so
// the report survives however the process exits.
function emit(text, fd = 1) {
  const buf = Buffer.from(text, "utf8");
  let off = 0;
  while (off < buf.length) {
    try {
      off += writeSync(fd, buf, off, buf.length - off);
    } catch (e) {
      // Node puts pipes in non-blocking mode, so a full buffer surfaces as
      // EAGAIN. The reader is still there and will drain it — retry rather
      // than drop the rest of the report.
      if (e.code === "EAGAIN") continue;
      // The reader went away (`| head`, `| grep -q`). Nothing left to say.
      if (e.code === "EPIPE") return;
      throw e;
    }
  }
}

// ---------------------------------------------------------------------------
// Rule catalog: code -> { name, severity, why }
// (severity: "error" fails the run; "warn" only fails under --strict)
// ---------------------------------------------------------------------------
const RULES = {
  SPEC001: { name: "missing-frontmatter", severity: "error" },
  SPEC002: { name: "missing-required-field", severity: "error" },
  SPEC003: { name: "invalid-type", severity: "error" },
  SPEC004: { name: "invalid-status", severity: "error" },
  SPEC005: { name: "invalid-id-format", severity: "error" },
  SPEC006: { name: "id-filename-mismatch", severity: "error" },
  SPEC007: { name: "type-prefix-mismatch", severity: "error" },
  SPEC008: { name: "invalid-timestamp", severity: "error" },
  SPEC009: { name: "updated-before-created", severity: "error" },
  SPEC010: { name: "duplicate-id", severity: "error" },
  SPEC011: { name: "dir-file-name-mismatch", severity: "error" },
  SPEC012: { name: "misplaced-entity", severity: "error" },
  SPEC013: { name: "slug-too-long", severity: "warn" },
  SPEC014: { name: "h1-title-mismatch", severity: "warn" },
  SPEC015: { name: "broken-reference", severity: "error" },
  SPEC016: { name: "parent-type-mismatch", severity: "error" },
  SPEC017: { name: "missing-entity-field", severity: "error" },
  SPEC018: { name: "broken-markdown-link", severity: "warn" },
  SPEC019: { name: "one-directional-link", severity: "warn" },
  SPEC020: { name: "stray-file", severity: "warn" },
  SPEC021: { name: "missing-entity-file", severity: "error" },
  SPEC022: { name: "feature-missing-goals", severity: "warn" },
  // OKF trees only (state "okf"):
  SPEC023: { name: "okf-legacy-key", severity: "error" },
  SPEC024: { name: "okf-status-pair-mismatch", severity: "error" },
  SPEC025: { name: "okf-type-not-prose", severity: "warn" },
  SPEC026: { name: "okf-status-history-invalid", severity: "error" },
  SPEC027: { name: "okf-superseded-by-invalid", severity: "error" },
  SPEC028: { name: "okf-yaml-reading-difference", severity: "error" },
  SPEC029: { name: "okf-inline-cr-reference", severity: "warn" },
  SPEC030: { name: "okf-closed-reason-invalid", severity: "error" },
  SPEC031: { name: "okf-description-misused", severity: "warn" },
  // Both formats:
  SPEC032: { name: "unknown-change-type", severity: "warn" },
  SPEC033: { name: "slug-characters", severity: "warn" },
};

const OKF_CLOSED_REASONS = ["rejected", "cancelled", "superseded", "duplicate", "obsolete"];
// Generated files of an OKF bundle, reserved at every level (never specs).
const OKF_RESERVED = new Set(["index.md", "log.md"]);

// ID format regexes (verbatim from speclan-format/references/validation-rules.md).
// S-/AC-/T- types are DEPRECATED and intentionally absent.
const ID_PATTERNS = {
  goal: /^G-\d{3}$/,
  feature: /^F-\d{4}$/,
  requirement: /^R-\d{4}$/,
  changeRequest: /^CR-\d{4}$/,
  template: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
};

const VALID_TYPES = ["goal", "feature", "requirement", "changeRequest", "template"];
// The tooling (generate-id.mjs KEBAB_ALIASES, query.mjs) accepts the kebab
// spelling for change requests, and it is the dominant on-disk convention.
const TYPE_ALIASES = { "change-request": "changeRequest" };
const normalizeType = (t) => (typeof t === "string" && TYPE_ALIASES[t]) || t;

// All entities — Change Requests included — use the same lifecycle. The legacy
// CR-specific statuses (pending/merged/closed) are retired; real CRs use
// draft/…/released like everything else.
const STANDARD_STATUS = [
  "draft", "review", "approved", "in-development", "under-test", "released", "deprecated",
];
// Retired CR-only statuses and their standard-lifecycle replacement (used by --fix).
const LEGACY_STATUS_MAP = { pending: "draft", merged: "released", closed: "deprecated" };

const TYPE_PREFIX = { goal: "G", feature: "F", requirement: "R", changeRequest: "CR" };
const PREFIX_TYPE = { G: "goal", F: "feature", R: "requirement", CR: "changeRequest" };

// change-requests.md: the six labels. `changeType` is informal: no step
// depends on it, so an unknown value is a warning (SPEC032), never an error.
const CR_CHANGE_TYPES = ["enhancement", "bugfix", "breaking", "deprecation", "documentation", "artifact"];
// Change Requests exist for Features and Requirements only (never a Goal).
const CR_PARENT_TYPES = ["feature", "requirement"];

// Directories not linted: their contents are not checked for structure, naming,
// frontmatter or references. Archived entities are still scanned for their IDs
// (see collectArchived) — an archived entity keeps its ID, so it must still
// count for uniqueness, or a duplicate passes this check green.
const SKIP_DIRS = new Set(["artifacts", "templates", "_archived", ".local", "node_modules", ".git"]);
const ARCHIVE_DIRS = new Set(["_archived"]);

// Maximum length of the `-slug` that follows an entity ID in a filename or
// directory name. Windows still refuses paths over 260 characters; features
// nest several levels deep and directory-based entities repeat their slug at
// the leaf (`F-####-slug/F-####-slug.md`), so every character costs twice on
// the way down. Warn rather than error: trees predating the cap are full of
// longer slugs, and renaming one means renaming its directory, the file inside
// it, and every reference pointing at it.
const MAX_SLUG_LEN = 20;
const REVERSE_GOAL_HINT = true;

const ISO_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/;

// ---------------------------------------------------------------------------
// CLI parsing
// ---------------------------------------------------------------------------
const USAGE = `Usage: check-tree.mjs [OPTIONS] [speclan-dir]

Check a SPECLAN tree for consistency: structure, frontmatter, ID uniqueness,
naming, placement, and reference integrity. Reports each issue with the rule
broken, an explanation, and a fix hint.

Options:
  --json         Emit a JSON report instead of grouped text
  --strict       Treat warnings as failures (exit 1 on any warning)
  --fix          Auto-fix safe, unambiguous issues in place (see below), then
                 report what was fixed and what remains
  -h, --help     Show this help

Auto-fixable (frontmatter-only, reversible via git):
  SPEC004  invalid-status            migrate a retired legacy status (pending->draft;
                                     a merged/closed CR is finished, so frozen)
  SPEC006  id-filename-mismatch      set frontmatter id to the filename ID
  SPEC008  invalid-timestamp         reformat a parseable date to a plain YYYY-MM-DD
  SPEC009  updated-before-created    clamp updated to created's date (YYYY-MM-DD)

  --fix never changes a frozen file: a deprecated spec or a finished change
  request (released or deprecated, or under _archived/). Such issues are
  reported as "not fixed: frozen".

Arguments:
  speclan-dir    Path to the speclan directory (default: auto-detect, else ./speclan)

Formats: legacy SPECLAN trees and OKF trees (state "okf") are both checked,
each by its own rules. OKF frontmatter is read by the SPECLAN product's own
decoder; SPEC023..SPEC031 apply to OKF trees only. --fix is refused on OKF
trees (frontmatter there is written by SPECLAN tools only).

Exit codes: 0 = clean (after any fixes), 1 = issues remain or usage error,
            2 = not checked: the tree is half-migrated or update-required
                (or its format could not be determined), or --fix on an OKF tree.
`;

function parseArgs(argv) {
  const opts = { json: false, strict: false, fix: false, dir: "" };
  for (const arg of argv) {
    if (arg === "--json") opts.json = true;
    else if (arg === "--strict") opts.strict = true;
    else if (arg === "--fix") opts.fix = true;
    else if (arg === "-h" || arg === "--help") {
      emit(USAGE);
      process.exit(0);
    } else if (arg.startsWith("-")) {
      emit(`ERROR: Unknown option: ${arg}\n\n${USAGE}`, 2);
      process.exit(1);
    } else if (!opts.dir) {
      opts.dir = arg;
    } else {
      emit("ERROR: Multiple speclan-dir arguments provided\n\n" + USAGE, 2);
      process.exit(1);
    }
  }
  return opts;
}

// ---------------------------------------------------------------------------
// speclan root detection (mirrors detect-speclan.mjs)
// ---------------------------------------------------------------------------
function isDir(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

// Root search is shared with the hooks: a root has goals/ or features/, or the
// OKF marker index.md.
function detectSpeclan(startDir) {
  return findSpeclanRoot(startDir);
}

// ---------------------------------------------------------------------------
// Frontmatter parser (line-based, no YAML dep). Handles scalars, block arrays,
// inline arrays, and block scalars (|, >). Good enough for SPECLAN frontmatter.
// ---------------------------------------------------------------------------
function stripQuotes(s) {
  const t = s.trim();
  if (t.length >= 2 && t[0] === "'" && t.endsWith("'")) {
    // YAML single-quoted: '' is the only escape (a literal ').
    return t.slice(1, -1).replace(/''/g, "'");
  }
  if (t.length >= 2 && t[0] === '"' && t.endsWith('"')) {
    // YAML double-quoted: backslash escapes. JSON covers the common ones;
    // anything JSON cannot read is kept as written.
    try {
      return JSON.parse(t);
    } catch {
      return t.slice(1, -1);
    }
  }
  return t;
}

// Decode a YAML block scalar body (`|` literal or `>` folded). Lines are
// de-indented by the first content line's indentation; folded lines join with
// a space, a blank line stands for a line break. The result is trimmed, as the
// checker compares values without surrounding whitespace.
function blockScalar(rawLines, folded) {
  const first = rawLines.find((l) => l.trim() !== "");
  if (first === undefined) return "";
  const indent = first.match(/^\s*/)[0].length;
  const lines = rawLines.map((l) => (l.trim() === "" ? "" : l.slice(Math.min(indent, l.match(/^\s*/)[0].length))));
  if (!folded) return lines.join("\n").trim();
  let out = "";
  let prevBlank = true;
  for (const l of lines) {
    if (l === "") {
      out += "\n";
      prevBlank = true;
    } else {
      out += (prevBlank ? "" : " ") + l;
      prevBlank = false;
    }
  }
  return out.trim();
}

function parseFrontmatter(content) {
  const lines = content.split(/\r?\n/);
  if (lines[0] !== "---") return { ok: false, data: {}, keys: new Set(), body: content };

  const data = {};
  const keys = new Set();
  let i = 1;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line === "---") {
      i++;
      break;
    }
    if (/^\s*$/.test(line) || /^\s*#/.test(line)) continue;

    const m = line.match(/^([A-Za-z0-9_]+):\s?(.*)$/);
    if (!m) continue; // stray line inside frontmatter — ignore
    const key = m[1];
    const val = m[2] === undefined ? "" : m[2];
    keys.add(key);

    if (val === "") {
      // Possible block array (following "  - item" lines) or genuinely empty.
      const items = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const im = lines[j].match(/^\s*-\s+(.*)$/);
        if (im) {
          items.push(stripQuotes(im[1]));
          continue;
        }
        break;
      }
      data[key] = items.length ? items : "";
      if (items.length) i = j - 1;
      continue;
    }

    if (/^[|>][-+]?$/.test(val)) {
      // Block scalar — collect indented / blank lines.
      const buf = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        if (/^\s+/.test(lines[j]) || /^\s*$/.test(lines[j])) buf.push(lines[j]);
        else break;
      }
      data[key] = blockScalar(buf, val[0] === ">");
      i = j - 1;
      continue;
    }

    const inline = val.match(/^\[(.*)\]$/);
    if (inline) {
      data[key] = inline[1]
        .split(",")
        .map((s) => stripQuotes(s))
        .filter((s) => s !== "");
      continue;
    }

    data[key] = stripQuotes(val);
  }

  return { ok: true, data, keys, body: lines.slice(i).join("\n") };
}

// ---------------------------------------------------------------------------
// Tree walk & collection
// ---------------------------------------------------------------------------
// name (no extension) -> { type, id } or null. Classification by prefix only;
// strict format is validated separately (SPEC005).
function classify(name) {
  const m = name.match(/^(CR|G|F|R)-(\d+)/);
  if (!m) return null;
  return { type: PREFIX_TYPE[m[1]], id: `${m[1]}-${m[2]}` };
}

function safeReaddir(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function entryKind(dir, ent) {
  let d = ent.isDirectory();
  let f = ent.isFile();
  if (ent.isSymbolicLink()) {
    try {
      const st = statSync(join(dir, ent.name));
      d = st.isDirectory();
      f = st.isFile();
    } catch {
      return { dir: false, file: false };
    }
  }
  return { dir: d, file: f };
}

// Recursively collect directories and markdown files (skip SKIP_DIRS / dotdirs).
function collect(dir, acc) {
  for (const ent of safeReaddir(dir)) {
    const { dir: isD, file: isF } = entryKind(dir, ent);
    const full = join(dir, ent.name);
    if (isD) {
      if (ARCHIVE_DIRS.has(ent.name)) {
        collectArchived(full, acc);
        continue;
      }
      if (SKIP_DIRS.has(ent.name) || ent.name.startsWith(".")) continue;
      acc.dirs.push(full);
      collect(full, acc);
    } else if (isF && ent.name.endsWith(".md")) {
      acc.files.push(full);
    }
  }
}

// Inside an archive: collect entity IDs only. These paths are never linted —
// an archived file is not held to slug, status or reference rules — but the ID
// it holds is still taken, and SPEC010 has to see it.
function collectArchived(dir, acc) {
  for (const ent of safeReaddir(dir)) {
    const { dir: isD, file: isF } = entryKind(dir, ent);
    const full = join(dir, ent.name);
    if (isD) {
      if (ent.name === "node_modules" || ent.name === ".git") continue;
      // Every entity-named directory counts, change requests included: a CR is
      // usually a flat file but is a directory whenever it has attachments of
      // its own, and that shape holds an ID exactly like any other.
      //
      // Do not reintroduce the live resolver's `c.type !== "changeRequest"`
      // filter here. There it is harmless — a CR directory still registers via
      // the entity .md inside it — but this function has no second path: the
      // ID is recorded once, wherever it is found first. Pairing that filter
      // with a "skip a file that repeats its own directory's name" guard
      // (which this branch deliberately does not have; archivedById dedupes by
      // ID instead) makes an archived CR directory invisible to SPEC010, and a
      // live duplicate of it then passes the check green. Both filters look
      // correct alone; their intersection drops the entity entirely.
      const c = classify(ent.name);
      if (c) acc.archived.push({ idName: c.id, path: full });
      collectArchived(full, acc);
    } else if (isF && ent.name.endsWith(".md")) {
      const c = classify(basename(ent.name, ".md"));
      if (c) acc.archived.push({ idName: c.id, path: full });
    }
  }
}

// ---------------------------------------------------------------------------
// Main checking
// ---------------------------------------------------------------------------
function run(root, okf = false) {
  const displayBase = dirname(root); // so paths render as "speclan/features/..."
  const rel = (p) => relative(displayBase, p);

  const issues = [];
  // Stale entries in informal link lists (goals, requirements, contributors,
  // feature) are hints, never errors (type-specific-fields.md:37); a CR's
  // parentId stays an error.
  const INFORMAL = { severity: "warn" };
  const add = (code, file, message, hint, extra = {}) => {
    issues.push({
      rule: code,
      name: RULES[code].name,
      severity: RULES[code].severity,
      file: rel(file),
      message,
      hint,
      ...extra,
    });
  };

  const acc = { dirs: [], files: [], archived: [] };
  collect(root, acc);
  // Deduplicate: the same ID may appear as an archived directory and again as a
  // file inside it under a different name.
  const archivedById = new Map();
  for (const a of acc.archived) {
    if (!archivedById.has(a.idName)) archivedById.set(a.idName, a);
  }

  // --- Resolve entities ---------------------------------------------------
  // Directory-based entities: dirs named like an entity, anywhere in the tree.
  const entities = []; // { type, idName, slug, dir, file (or null), rootRel }
  const entityFiles = new Set(); // absolute paths that are entity .md files

  for (const d of acc.dirs) {
    const base = basename(d);
    const c = classify(base);
    if (!c) continue; // ordinary dir (requirements/, change-requests/, feature-body dirs handled elsewhere)
    // Only F/R/G are directory-based; CR/template are flat.
    if (c.type === "changeRequest" || c.type === "template") continue;

    const slug = base.slice(c.id.length + 1); // after "F-1049-"
    const expected = join(d, `${base}.md`);
    const directMds = safeReaddir(d)
      .filter((e) => entryKind(d, e).file && e.name.endsWith(".md"))
      .map((e) => e.name);

    let file = null;
    if (existsSync(expected)) {
      file = expected;
    } else {
      const sameId = directMds.find((n) => {
        const cc = classify(basename(n, ".md"));
        return cc && cc.id === c.id;
      });
      if (sameId) {
        file = join(d, sameId);
        add(
          "SPEC011",
          file,
          `directory "${base}/" contains "${sameId}" — directory name and entity filename must match`,
          `rename the file to "${base}.md" (or rename the directory to "${basename(sameId, ".md")}/")`
        );
      } else {
        add(
          "SPEC021",
          d,
          `entity directory "${base}/" has no matching "${base}.md" file`,
          `create ${base}/${base}.md with valid frontmatter, or remove the empty directory`
        );
      }
    }
    if (file) entityFiles.add(file);
    entities.push({ type: c.type, idName: c.id, slug, dir: d, file, rootRel: relative(root, d) });
  }

  // Flat entities: goal files directly in goals/, and CR files in change-requests/.
  for (const f of acc.files) {
    const base = basename(f, ".md");
    const c = classify(base);
    if (!c) continue;
    const parent = basename(dirname(f));
    const slug = base.slice(c.id.length + 1);

    if (c.type === "goal" && parent === "goals") {
      entityFiles.add(f);
      entities.push({ type: "goal", idName: c.id, slug, dir: dirname(f), file: f, rootRel: relative(root, f) });
    } else if (c.type === "changeRequest") {
      entityFiles.add(f);
      entities.push({
        type: "changeRequest",
        idName: c.id,
        slug,
        dir: dirname(f),
        file: f,
        rootRel: relative(root, f),
      });
    }
  }

  // --- Stray files (SPEC020): .md under entity subtrees that are not entity
  //     files and not a known non-entity doc.
  const ROOT_DOCS = new Set(["mission.md", "vision.md", "AGENTS.md", "CLAUDE.md", "README.md"]);
  for (const f of acc.files) {
    if (entityFiles.has(f)) continue;
    const segs = relative(root, f).split("/");
    const inEntitySubtree =
      segs[0] === "features" || segs[0] === "goals" || segs.includes("change-requests");
    if (!inEntitySubtree) continue; // root docs, etc.
    if (ROOT_DOCS.has(basename(f))) continue;
    if (okf && OKF_RESERVED.has(basename(f))) continue;
    const c = classify(basename(f, ".md"));
    // A directory-based entity's own file was already claimed; anything left that
    // classifies is a misnamed/duplicate entity file, anything else is a stray doc.
    add(
      "SPEC020",
      f,
      c
        ? `"${basename(f)}" is inside an entity directory but is not that entity's file`
        : `"${basename(f)}" is not a recognized SPECLAN entity file`,
      c
        ? `move it to its own ${c.type} directory, or delete it if obsolete`
        : `entity files must be named <ID>-<slug>.md (G/F/R/CR); move docs under artifacts/ or delete`
    );
  }

  // --- ID uniqueness (SPEC010) -------------------------------------------
  // Archived entities take part: they hold real IDs, and a live entity that
  // reuses one is a duplicate even though the archived file itself is unlinted.
  const byId = new Map(); // idName -> [entities]
  for (const e of entities) {
    if (!byId.has(e.idName)) byId.set(e.idName, []);
    byId.get(e.idName).push(e);
  }
  for (const [id, a] of archivedById) {
    if (!byId.has(id)) continue; // archived-only ID: taken, but not a duplicate
    byId.get(id).push({ idName: id, file: a.path, dir: a.path, rootRel: `${relative(root, a.path)} (archived)`, archived: true });
  }
  for (const [id, list] of byId) {
    if (list.length > 1) {
      for (const e of list) {
        if (e.archived) continue; // never report an issue against an unlinted path
        add(
          "SPEC010",
          e.file || e.dir,
          `ID ${id} is used by ${list.length} entities: ${list.map((x) => x.rootRel).join(", ")}`,
          `IDs must be unique across the whole tree — regenerate one with the speclan-id-generator skill`
        );
      }
    }
  }

  // Index for reference resolution (first entity wins on dup).
  const idIndex = new Map();
  for (const e of entities) if (!idIndex.has(e.idName)) idIndex.set(e.idName, e);

  // --- Placement (SPEC012) -----------------------------------------------
  // Nearest requirement directory among an entity's ancestors (not itself):
  // nothing but change requests (and artifacts) may live inside a requirement
  // (directory-structure.md, tree-invariants.md 1-2).
  const requirementAncestor = (segs) => {
    for (let i = segs.length - 2; i >= 0; i--) {
      const c = classify(segs[i]);
      if (c && c.type === "requirement") return segs[i];
    }
    return null;
  };
  for (const e of entities) {
    const segs = e.rootRel.split("/");
    if (e.type === "goal") {
      if (segs[0] !== "goals") {
        add("SPEC012", e.file || e.dir, `goal ${e.idName} is not under goals/`, `move it to goals/${basename(e.rootRel)}`);
      }
    } else if (e.type === "feature") {
      const parent = segs[segs.length - 2];
      if (segs[0] !== "features") {
        add("SPEC012", e.file || e.dir, `feature ${e.idName} is not under features/`, `move the feature directory under features/ (nested inside its parent feature if it is a child)`);
      } else if (parent === "requirements" || parent === "change-requests") {
        add("SPEC012", e.file || e.dir, `feature ${e.idName} is nested inside "${parent}/", which only holds ${parent === "requirements" ? "requirements" : "change requests"}`, `child features live directly inside the parent feature directory, not under ${parent}/`);
      } else if (requirementAncestor(segs)) {
        add("SPEC012", e.file || e.dir, `feature ${e.idName} is nested inside requirement "${requirementAncestor(segs)}/" — a requirement has no child features`, `move the feature directory into a feature (a requirement holds only its own file, artifacts/ and change-requests/)`);
      }
    } else if (e.type === "requirement") {
      const parent = segs[segs.length - 2];
      if (parent !== "requirements") {
        add("SPEC012", e.file || e.dir, `requirement ${e.idName} is not inside a requirements/ directory (found under "${parent}/")`, `move it to <parent-feature>/requirements/${basename(e.rootRel)}`);
      } else if (requirementAncestor(segs)) {
        add("SPEC012", e.file || e.dir, `requirement ${e.idName} is nested inside requirement "${requirementAncestor(segs)}/" — requirements do not nest`, `move it to the parent feature's requirements/ directory (every requirement belongs to exactly one feature)`);
      }
    } else if (e.type === "changeRequest") {
      // A CR lives in <parent>/change-requests/ (a flat CR-####-slug.md, or a
      // CR-####-slug/ directory when it has attachments), where <parent> is
      // the Feature or Requirement directory it modifies. Name-derived, so it
      // also fires when the frontmatter is unreadable; the parentId agreement
      // is checked with the frontmatter below.
      const at = segs.lastIndexOf("change-requests");
      const holder = at > 0 ? classify(segs[at - 1]) : null;
      if (at === -1) {
        add("SPEC012", e.file || e.dir, `change request ${e.idName} is not inside a change-requests/ directory`, `move it to <parent-entity>/change-requests/`);
      } else if (!holder || (holder.type !== "feature" && holder.type !== "requirement")) {
        add("SPEC012", e.file || e.dir, `change request ${e.idName} is in "${segs.slice(0, at + 1).join("/")}/", which does not belong to a feature or requirement`, `move it to the change-requests/ directory of the feature or requirement it modifies (<parent>/change-requests/); there is no tree-level change-requests/`);
      } else {
        e.crHolder = holder.id;
      }
    }
  }

  // --- Slug length (SPEC013) ---------------------------------------------
  // Name-derived, so it runs for every entity — including ones whose
  // frontmatter is missing or unparseable.
  for (const e of entities) {
    if (e.slug && e.slug.length > MAX_SLUG_LEN) {
      add(
        "SPEC013",
        e.file || e.dir,
        `filename slug "${e.slug}" is ${e.slug.length} characters — the cap is ${MAX_SLUG_LEN}`,
        `shorten the slug to "${shortenSlug(e.slug)}" (keep \`title:\` fully descriptive) — renaming a directory-based entity means renaming the directory, the file inside it, and every reference to it`
      );
    }
  }

  // --- Slug characters (SPEC033) -----------------------------------------
  // Slugs are lowercase ASCII letters, digits and single hyphens
  // (filename-slugs.md). A warning: renaming means moving files and links.
  for (const e of entities) {
    if (e.slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.slug)) {
      add(
        "SPEC033",
        e.file || e.dir,
        `filename slug "${e.slug}" is not kebab-case (lowercase a-z and 0-9, words joined by single hyphens, no leading or trailing hyphen)`,
        `new specs get slugs from lowercase letters, digits and hyphens only; renaming an existing one means renaming its directory, the file inside it, and every reference to it`
      );
    }
  }

  // --- Per-entity content checks -----------------------------------------
  // Key names as the file spells them: legacy keys, or x-speclan-* in OKF.
  const K = (k) => (okf ? CANONICAL_TO_OKF.get(k) ?? k : k);
  const records = okf ? readMany(entities.filter((e) => e.file).map((e) => e.file)) : null;
  const frozenFiles = new Set();
  let filesChecked = 0;
  for (const e of entities) {
    if (!e.file) continue; // SPEC021 already reported
    filesChecked++;
    let fm;
    if (okf) {
      fm = okfFrontmatter(records.get(e.file), e, add);
      if (!fm) continue;
    } else {
      let content;
      try {
        content = readFileSync(e.file, "utf8");
      } catch {
        continue;
      }
      fm = parseFrontmatter(content);
    }
    if (!fm.ok) {
      add("SPEC001", e.file, `file does not start with a YAML frontmatter block (--- ... ---)`, `add frontmatter with at least ${okf ? "x-speclan-id, type, title, status, x-speclan-status, x-speclan-owner, x-speclan-created, x-speclan-updated" : "id, type, title, status, owner, created, updated"}`);
      continue;
    }
    const d = fm.data;

    // Effective type: declared (normalized) if valid, else derived from filename prefix.
    const declaredType = typeof d.type === "string" ? d.type : "";
    const declaredNorm = okf ? entityTypeKeyFromAny(declaredType) ?? declaredType : normalizeType(declaredType);
    const effType = VALID_TYPES.includes(declaredNorm) ? declaredNorm : e.type;

    // SPEC002 — required common fields present & non-empty.
    const required = okf
      ? ["x-speclan-id", "type", "title", "status", "x-speclan-status", "x-speclan-owner", "x-speclan-created", "x-speclan-updated"]
      : ["id", "type", "title", "status", "owner", "created", "updated"];
    const src = okf ? fm.raw : d;
    for (const key of required) {
      const v = src[key];
      const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
      if (empty) {
        add("SPEC002", e.file, `required field "${key}" is missing or empty`, `add "${key}:" to the frontmatter with a non-empty value`);
      }
    }

    // SPEC003 — type value valid (accepting the change-request alias).
    if (okf && d.type !== undefined && d.type !== "" && VALID_TYPES.includes(declaredNorm) && d.type !== OKF_TYPE_NAMES[declaredNorm]) {
      add("SPEC025", e.file, `type "${d.type}" is not the OKF prose name`, `set type: ${OKF_TYPE_NAMES[declaredNorm]}`);
    }
    if (d.type !== undefined && d.type !== "" && !VALID_TYPES.includes(declaredNorm)) {
      add("SPEC003", e.file, `type "${d.type}" is not a valid SPECLAN type`, `set type to one of: ${VALID_TYPES.join(", ")} (or "change-request")`);
    }

    // SPEC005 — id format matches (effective) type.
    if (typeof d.id === "string" && d.id !== "") {
      const pat = ID_PATTERNS[effType];
      if (pat && !pat.test(d.id)) {
        add("SPEC005", e.file, `id "${d.id}" does not match the ${effType} format ${pat}`, `use ${TYPE_PREFIX[effType]}-${effType === "goal" ? "###" : "####"} (zero-padded)`);
      }
    }

    // SPEC006 — frontmatter id matches filename id.
    if (typeof d.id === "string" && d.id !== "" && d.id !== e.idName) {
      add("SPEC006", e.file, `frontmatter ${K("id")} "${d.id}" ≠ filename id "${e.idName}"`, `the filename is the source of truth — set ${K("id")}: ${e.idName}, or rename the file/dir to match "${d.id}"`, okf ? {} : {
        fix: { path: e.file, field: "id", value: e.idName, quote: false },
      });
    }

    // SPEC007 — declared type prefix matches id prefix.
    if (VALID_TYPES.includes(declaredNorm) && TYPE_PREFIX[declaredNorm]) {
      const expectPrefix = TYPE_PREFIX[declaredNorm];
      const idPrefix = e.idName.split("-")[0];
      if (idPrefix !== expectPrefix) {
        add("SPEC007", e.file, `type "${d.type}" expects id prefix "${expectPrefix}-" but id is "${e.idName}"`, `fix either type or id so they agree`);
      }
    }

    // SPEC004 — status valid (same lifecycle for every entity type). A retired
    // legacy status (pending/merged/closed) is auto-fixable via its mapping.
    if (okf && fm.lifecycleError) {
      add("SPEC004", e.file, `x-speclan-status is not readable: ${fm.lifecycleError}`, `set x-speclan-status to one of: ${STANDARD_STATUS.join(", ")} (and the derived status to match)`);
    } else if (okf && typeof d.status === "string" && d.status !== "" && !STANDARD_STATUS.includes(d.status)) {
      add("SPEC004", e.file, `x-speclan-status "${d.status}" is not a valid SPECLAN status`, `use one of: ${STANDARD_STATUS.join(", ")}`);
    } else if (!okf && typeof d.status === "string" && d.status !== "" && !STANDARD_STATUS.includes(d.status)) {
      const mapped = LEGACY_STATUS_MAP[d.status];
      add(
        "SPEC004",
        e.file,
        `status "${d.status}" is not a valid SPECLAN status`,
        mapped
          ? (effType === "changeRequest" || e.type === "changeRequest") && mapped !== "draft"
            ? `retired status — "${d.status}" means "${mapped}": the change request is finished and read-only, so don't edit it; report it to the user`
            : `retired status — map "${d.status}" → "${mapped}"`
          : `use one of: ${STANDARD_STATUS.join(", ")}`,
        mapped ? { fix: { path: e.file, field: "status", value: mapped, quote: false } } : {}
      );
    }

    // SPEC008 / SPEC009 — timestamps.
    const created = typeof d.created === "string" ? d.created : "";
    const updated = typeof d.updated === "string" ? d.updated : "";
    const validDate = (v) => v !== "" && ISO_RE.test(v) && !Number.isNaN(Date.parse(v));
    for (const field of ["created", "updated"]) {
      const v = field === "created" ? created : updated;
      if (v !== "" && !validDate(v)) {
        const canon = canonicalDate(v); // parseable but non-canonical → fixable
        add(
          "SPEC008",
          e.file,
          `${K(field)} "${v}" is not a valid ISO-8601 date/timestamp`,
          `use a calendar date: YYYY-MM-DD, e.g. "2025-12-29"`,
          canon && !okf ? { fix: { path: e.file, field, value: canon, quote: true } } : {}
        );
      }
    }
    // Compare by calendar day when either value is date-only, so a date-only
    // "updated" on the same day as a timestamped "created" is not a false hit.
    if (validDate(created) && validDate(updated) && created.slice(0, 10) !== updated.slice(0, 10) && Date.parse(updated) < Date.parse(created)) {
      add("SPEC009", e.file, `${K("updated")} (${updated}) is earlier than ${K("created")} (${created})`, `set ${K("updated")} to the date of the last content change, as YYYY-MM-DD (never earlier than ${K("created")})`, okf ? {} : {
        fix: { path: e.file, field: "updated", value: created.slice(0, 10), quote: true },
      });
    }

    // SPEC014 — body H1 matches title (warn).
    if (typeof d.title === "string" && d.title !== "") {
      const firstLine = fm.body.split(/\r?\n/).find((l) => l.trim() !== "");
      if (firstLine === undefined || !/^#\s+/.test(firstLine)) {
        add("SPEC014", e.file, `body does not start with an H1 heading matching the title "${d.title}"`, `make the first non-empty body line "# ${d.title}"`);
      } else {
        const h1 = firstLine.replace(/^#\s+/, "").trim();
        if (h1 !== d.title) {
          add("SPEC014", e.file, `body H1 "${h1}" ≠ frontmatter title "${d.title}"`, `change the H1 to "# ${d.title}" (or update the title field)`);
        }
      }
    }

    // Entity-specific field checks. Calibrated against the real trees: the
    // parent of a requirement/sub-feature/CR is expressed STRUCTURALLY (by
    // directory nesting), so `feature:` on requirements is optional, and
    // `goals` on features is inconsistently applied — hence a warning, not an
    // error. CR narrative lives in the body, so `description`/`changes` are not
    // required frontmatter. Only the load-bearing CR pointers are required.
    if (effType === "feature") {
      const g = d.goals;
      // Goal–Feature links are informal; sub-features inherit their ancestors' goals
      // (both formats).
      const nestedFeature = structuralParentFeature(e.rootRel) !== null;
      if (!nestedFeature && (g === undefined || (Array.isArray(g) ? g.length === 0 : g === ""))) {
        add("SPEC022", e.file, `feature ${e.idName} has no "${K("goals")}" — features should link the goal(s) they contribute to`, `add "${K("goals")}:" listing at least one G-### (sub-features may inherit via their parent)`);
      }
    } else if (effType === "changeRequest") {
      for (const key of ["parentId", "parentType", "changeType"]) {
        const v = d[key];
        if (v === undefined || v === "") {
          add("SPEC017", e.file, `change request ${e.idName} is missing required field "${K(key)}"`, `add "${K(key)}:" to the CR frontmatter`);
        }
      }
      if (typeof d.changeType === "string" && d.changeType !== "" && !CR_CHANGE_TYPES.includes(d.changeType)) {
        add("SPEC032", e.file, `${K("changeType")} "${d.changeType}" is not one of the known labels`, `the label is informal; the usual values are: ${CR_CHANGE_TYPES.join(", ")}`);
      }

    }

    if (okf) okfEntityChecks(e, fm, effType, add);

    // Frozen (P9): a deprecated spec, or a finished change request (released =
    // merged, deprecated = abandoned; the retired merged/closed count as
    // their mapped status). --fix never writes to these files.
    const life = okf ? fm.lifecycle : LEGACY_STATUS_MAP[d.status] ?? d.status;
    const isCrFile = effType === "changeRequest" || e.type === "changeRequest";
    if (life === "deprecated" || (isCrFile && life === "released") || /(^|\/)_archived(\/|$)/.test(e.rootRel)) {
      frozenFiles.add(e.file);
    }

    // Stash parsed data for cross-entity checks.
    e.fm = d;
    e.body = fm.body;
    if (okf) {
      e.raw = fm.raw;
      e.lifecycle = fm.lifecycle;
    }
  }

  // --- Cross-entity reference checks -------------------------------------
  const asArray = (v) => (Array.isArray(v) ? v : v === undefined || v === "" ? [] : [v]);

  for (const e of entities) {
    if (!e.fm) continue;
    const d = e.fm;

    if (e.type === "feature") {
      for (const gid of asArray(d.goals)) {
        const t = idIndex.get(gid);
        if (!t) add("SPEC015", e.file, `feature ${e.idName} references goal ${gid}, which does not exist`, `create the goal or fix the reference`, INFORMAL);
        else if (t.type !== "goal") add("SPEC015", e.file, `feature ${e.idName} lists ${gid} under "goals" but ${gid} is a ${t.type}`, `only goals belong in "goals:"`, INFORMAL);
        else if (REVERSE_GOAL_HINT && t.fm) {
          // The goal side is derived from this list. Hint only where the goal
          // keeps a list at all: an empty or absent one is allowed.
          const back = [...asArray(t.fm.contributors), ...asArray(t.fm.features)];
          if (back.length > 0 && !back.includes(e.idName)) {
            add("SPEC019", e.file, `feature ${e.idName} names goal ${gid}, but ${gid}'s "${K("contributors")}" does not list ${e.idName}`, `bring the goal side in line with ${e.idName}'s "${K("goals")}" (authoritative): add ${e.idName} to ${gid}'s "${K("contributors")}"`);
          }
        }
      }
      for (const rid of asArray(d.requirements)) {
        const t = idIndex.get(rid);
        if (!t) add("SPEC015", e.file, `feature ${e.idName} references requirement ${rid}, which does not exist`, `create the requirement or fix the reference`, INFORMAL);
        else if (t.type === "requirement" && t.fm && t.fm.feature && t.fm.feature !== e.idName) {
          add("SPEC019", e.file, `feature ${e.idName} lists requirement ${rid}, but ${rid}.feature = "${t.fm.feature}"`, `make the back-reference agree (requirement.feature should be ${e.idName})`);
        }
      }
    } else if (e.type === "requirement") {
      // `feature:` is optional (the structural parent directory is the source
      // of truth). When present it must resolve and agree with that parent.
      const fid = d.feature;
      if (fid && fid !== "") {
        const t = idIndex.get(fid);
        if (!t) add("SPEC015", e.file, `requirement ${e.idName} references feature ${fid}, which does not exist`, `fix the "feature:" reference or remove it (the parent directory is authoritative)`, INFORMAL);
        else if (t.type !== "feature") add("SPEC015", e.file, `requirement ${e.idName}.feature points at ${fid}, which is a ${t.type}`, `"feature:" must reference a Feature (F-####)`, INFORMAL);
        else {
          const sp = structuralParentFeature(e.rootRel);
          if (sp && sp !== fid) {
            add("SPEC019", e.file, `requirement ${e.idName} declares feature "${fid}" but is nested under feature "${sp}"`, `set feature: ${sp} to match the directory, or move the requirement`);
          }
        }
      }
    } else if (e.type === "goal") {
      // Feature.goals is the authoritative side of the link; Goal.contributors
      // is its derived back-direction (type-specific-fields.md). The legacy
      // Goal.features list is read like contributors, never required.
      const listed = new Set();
      for (const [field, ids] of [["contributors", asArray(d.contributors)], ["features", asArray(d.features)]]) {
        for (const fid of ids) {
          if (listed.has(fid)) continue;
          listed.add(fid);
          const t = idIndex.get(fid);
          if (field === "contributors" && !t) add("SPEC015", e.file, `goal ${e.idName} lists contributor ${fid}, which does not exist`, `fix the reference or remove it from "${K("contributors")}"`, INFORMAL);
          else if (field === "contributors" && t.type !== "feature") add("SPEC015", e.file, `goal ${e.idName} lists ${fid} as a contributor but it is a ${t.type}`, `"${K("contributors")}" must be Features (F-####)`, INFORMAL);
          else if (t && t.type === "feature" && t.fm && asArray(t.fm.goals).length > 0 && !asArray(t.fm.goals).includes(e.idName)) {
            // Only when the feature HAS goals but omits this one — a feature with
            // no goals at all is already covered by SPEC022.
            add("SPEC019", e.file, field === "contributors" ? `goal ${e.idName} lists feature ${fid} as contributor, but ${fid}.goals does not include ${e.idName}` : `goal ${e.idName} lists feature ${fid} in its legacy "features" list, but ${fid}.goals does not include ${e.idName}`, `${fid}'s "${K("goals")}" is authoritative: remove ${fid} from ${e.idName}'s "${K(field)}", or add ${e.idName} to ${fid}'s "${K("goals")}" if ${fid} really serves it (ask the user)`);
          }
        }
      }
    } else if (e.type === "changeRequest") {
      const pid = d.parentId;
      if (pid && pid !== "") {
        const t = idIndex.get(pid);
        if (!t) add("SPEC015", e.file, `change request ${e.idName} references parentId ${pid}, which does not exist`, `fix "parentId" to an existing entity`);
        else if (typeof d.parentType === "string" && d.parentType !== "" && t.type !== d.parentType && CR_PARENT_TYPES.includes(t.type)) {
          add("SPEC016", e.file, `CR ${e.idName} declares parentType "${d.parentType}" but ${pid} is a ${t.type}`, `set parentType: ${t.type}`);
        }
      }
      // The CR sits in its parent's own change-requests/ directory.
      if (pid && pid !== "" && CR_PARENT_TYPES.includes(idIndex.get(pid)?.type) && e.crHolder && e.crHolder !== pid) {
        add("SPEC012", e.file, `change request ${e.idName} has ${K("parentId")} ${pid} but sits in the change-requests/ directory of ${e.crHolder}`, `move the CR to ${pid}'s change-requests/ directory, or correct ${K("parentId")} if ${e.crHolder} is the spec it modifies (ask the user)`);
      }
      // A CR's parent is a Feature or a Requirement, never a Goal (or any other
      // type). One issue per CR: a mismatch with a valid parent is reported above.
      const t = pid ? idIndex.get(pid) : undefined;
      const declared = typeof d.parentType === "string" ? d.parentType : "";
      if ((declared !== "" && !CR_PARENT_TYPES.includes(declared) && !(t && CR_PARENT_TYPES.includes(t.type))) || (t && !CR_PARENT_TYPES.includes(t.type))) {
        add("SPEC016", e.file, `change request ${e.idName} has ${K("parentType")} "${declared || "(none)"}"${t ? ` and parent ${pid} is a ${t.type}` : ""} — change requests exist for features and requirements only`, `a change request modifies one feature or requirement; a goal never gets a change request (file it against the feature or requirement it changes)`);
      }
    }

    // SPEC027 — supersession (OKF): the successor ID resolves, a replaced
    // Goal/Feature/Requirement names one of its own kind, and superseded_by is
    // a relative path that resolves. The successor's own status is not
    // checked: a successor may be deprecated later, and a reactivated spec
    // keeps its successor; a recorded successor is never rewritten
    // (deprecation.md, Reactivation).
    if (okf && e.raw) {
      const sid = e.raw["x-speclan-superseded-by"];
      const spath = e.raw.superseded_by;
      // Never hint at rewriting the record: the spec is frozen when deprecated,
      // and a recorded successor is never rewritten, not even on reactivation.
      const frozenNote = `a recorded successor is never rewritten by an agent; report to the user`;
      if (sid !== undefined && sid !== null && sid !== "") {
        const t = idIndex.get(String(sid));
        if (!t) add("SPEC027", e.file, `x-speclan-superseded-by "${sid}" does not resolve to an entity in this tree`, `the successor may have been renamed or deleted; ${frozenNote}`);
        else if (e.type !== "changeRequest") {
          // Goal → Goal; Feature/Requirement → Feature or Requirement.
          const okKind = e.type === "goal" ? t.type === "goal" : t.type === "feature" || t.type === "requirement";
          if (!okKind) add("SPEC027", e.file, `${e.idName} is superseded by ${sid}, which is a ${t.type}`, `${e.type === "goal" ? "a replaced goal names a goal as its successor" : `a replaced ${e.type} names a feature or requirement as its successor`}; ${frozenNote}`);
          if (typeof spath === "string" && t.file && resolve(dirname(e.file), spath) !== t.file) {
            add("SPEC027", e.file, `superseded_by "${spath}" does not point at ${sid}'s file`, `${sid}'s file is "${relative(dirname(e.file), t.file)}"; ${frozenNote}`);
          }
        }
        if (e.type !== "changeRequest" && (spath === undefined || spath === null || spath === "")) {
          add("SPEC027", e.file, `x-speclan-superseded-by is set but superseded_by (relative path to the successor) is missing`, `a deprecated spec is frozen: superseded_by can only be set in the deprecating edit; report to the user`);
        }
      }
      if (typeof spath === "string" && spath !== "") {
        if (/^(\/|[a-z]+:)/i.test(spath)) add("SPEC027", e.file, `superseded_by "${spath}" is not a relative path`, `superseded_by is a path relative to this file; ${frozenNote}`);
        else if (!existsSync(resolve(dirname(e.file), spath))) add("SPEC027", e.file, `superseded_by "${spath}" does not resolve to a file`, `the successor's file may have moved; ${frozenNote}`);
      }
    }

    // SPEC018 — relative markdown links resolve (warn).
    if (typeof e.body === "string") {
      const seen = new Set();
      const re = /\]\(([^)]+?\.md)(#[^)]*)?\)/g;
      let mm;
      while ((mm = re.exec(e.body)) !== null) {
        const target = mm[1];
        if (/^(https?:|mailto:|\/)/i.test(target)) continue;
        if (seen.has(target)) continue;
        seen.add(target);
        const abs = resolve(dirname(e.file), target);
        if (!existsSync(abs)) {
          add("SPEC018", e.file, `markdown link target "${target}" does not resolve to a file`, `fix the relative path (links point to the .md file, e.g. ../goals/G-###-slug.md)`);
        }
      }
    }
  }

  // A fix on a frozen file is withdrawn; --fix reports it as not fixed.
  for (const i of issues) {
    if (i.fix && frozenFiles.has(i.fix.path)) {
      delete i.fix;
      i.frozen = true;
    }
  }

  return { issues, filesChecked, entityCount: entities.length, archivedIdsScanned: archivedById.size };
}

// ---------------------------------------------------------------------------
// OKF reading. The product's decoder (spec-tree-state --read-many) supplies:
// `raw` (the YAML mapping, keys as written), `decoded` (canonical keys) and
// `lifecycle` (from x-speclan-status; the unprefixed `status` is derived and
// never read as the lifecycle). Returns the same shape as parseFrontmatter,
// plus raw/lifecycle, or null after reporting an unreadable file.
// ---------------------------------------------------------------------------
const rawStr = (v) => (v === undefined || v === null ? "" : typeof v === "string" ? v : String(v));

function okfFrontmatter(rec, e, add) {
  if (!rec || !rec.ok) {
    add("SPEC001", e.file, `frontmatter could not be read: ${rec ? `${rec.error}: ${rec.message}` : "no result from the SPECLAN reader"}`, `fix the file so SPECLAN can read it`);
    return null;
  }
  if (rec.parseError || rec.raw === null || typeof rec.raw !== "object" || Array.isArray(rec.raw)) {
    if (!rec.parseError) return { ok: false };
    add("SPEC001", e.file, `frontmatter is not valid YAML: ${rec.parseError}`, `fix the YAML between the --- lines`);
    return null;
  }
  const raw = rec.raw;
  const d = { ...(rec.decoded || {}) };
  // Values for the shared checks: as written (YAML 1.2 strings), not normalised.
  d.id = rawStr(raw["x-speclan-id"]);
  d.type = rawStr(raw.type);
  d.title = rawStr(raw.title);
  d.created = rawStr(raw["x-speclan-created"]);
  d.updated = rawStr(raw["x-speclan-updated"]);
  let lifecycle = "";
  let lifecycleError = null;
  if (rec.lifecycle?.kind === "ok") lifecycle = rec.lifecycle.status || "";
  else if (rec.lifecycle?.kind === "unreadable") lifecycleError = rec.lifecycle.message || rec.lifecycle.reason || "unreadable";
  d.status = lifecycle;
  if (rec.decodeError && !lifecycleError) {
    // Decoding failed although YAML parsed: report it, keep checking what raw allows.
    add("SPEC001", e.file, `SPECLAN could not decode this frontmatter: ${rec.decodeError}`, `fix the frontmatter so SPECLAN can read it`);
  }
  let body = "";
  try {
    body = readFileSync(e.file).subarray(rec.bodyOffset ?? 0).toString("utf8"); // bodyOffset counts UTF-8 bytes
  } catch {}
  return { ok: true, data: d, body, raw, lifecycle, lifecycleError, yamlDiffs: rec.yamlReadingDifferences || [] };
}

function okfEntityChecks(e, fm, effType, add) {
  const { raw, lifecycle, yamlDiffs } = fm;
  const isCr = effType === "changeRequest";

  // SPEC028 — YAML 1.1 (what SPECLAN decodes with) and YAML 1.2 read differently.
  if (yamlDiffs.length) {
    add("SPEC028", e.file, `YAML 1.1 and 1.2 read these values differently: ${yamlDiffs.join(", ")}`, `quote the values (e.g. dates as '2026-05-08')`);
  }

  // SPEC023 — unprefixed SPECLAN keys (they block the whole tree).
  for (const k of LEGACY_ONLY_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, k)) {
      add("SPEC023", e.file, `unprefixed SPECLAN key "${k}" in an OKF file`, `rename it to "${CANONICAL_TO_OKF.get(k)}" (SPECLAN treats a tree with legacy keys in OKF files as half-migrated)`);
    }
  }

  // SPEC024 — the status pair: derived `status` must match x-speclan-status (D-1).
  if (lifecycle && typeof raw.status === "string") {
    const want = deriveOkfStatus(lifecycle, isCr ? "change-request" : "entity");
    if (want && raw.status !== want) {
      add("SPEC024", e.file, `status "${raw.status}" does not match x-speclan-status "${lifecycle}" (expected status: ${want})`, `set status: ${want} — the pair is always written together`);
    }
  }

  // SPEC026 — status history: a list, append-only chain, last entry = current lifecycle.
  // An absent history is fine (specs created or migrated before tracking).
  const h = raw[OKF_STATUS_HISTORY_KEY];
  if (h !== undefined && h !== null) {
    if (!Array.isArray(h)) {
      add("SPEC026", e.file, `${OKF_STATUS_HISTORY_KEY} is not a list`, `it must be a block list of {status, from, at, by} entries`);
    } else if (h.length) {
      let prev = null;
      h.forEach((entry, i) => {
        if (!entry || typeof entry !== "object" || typeof entry.status !== "string") {
          add("SPEC026", e.file, `${OKF_STATUS_HISTORY_KEY} entry ${i + 1} has no status`, `each entry is {status, from, at, by}`);
          prev = null;
          return;
        }
        if (!STANDARD_STATUS.includes(entry.status)) add("SPEC026", e.file, `${OKF_STATUS_HISTORY_KEY} entry ${i + 1} names an invalid status "${entry.status}"`, `use a lifecycle status`);
        if (prev && entry.from !== undefined && entry.from !== prev) {
          add("SPEC026", e.file, `${OKF_STATUS_HISTORY_KEY} entry ${i + 1} switches from "${entry.from}", but the previous entry entered "${prev}"`, `entries are append-only; one entry per switch, in order`);
        }
        if (entry.at === undefined || entry.at === null || entry.at === "") add("SPEC026", e.file, `${OKF_STATUS_HISTORY_KEY} entry ${i + 1} has no "at"`, `history entries are never edited; report to the user (SPECLAN's repair or the user resolves it)`);
        prev = entry.status;
      });
      const last = h[h.length - 1];
      if (lifecycle && last && typeof last.status === "string" && last.status !== lifecycle) {
        add("SPEC026", e.file, `x-speclan-status is "${lifecycle}" but the last history entry entered "${last.status}" — a status switch without its history entry`, `a status switch is missing its history entry; never add one after the fact; report to the user (set-status writes both in one step)`);
      }
    }
  }

  // SPEC030 — the closing / deprecation reason.
  const cr = raw["x-speclan-closed-reason"];
  if (cr !== undefined && cr !== null && cr !== "" && !OKF_CLOSED_REASONS.includes(cr)) {
    add("SPEC030", e.file, `x-speclan-closed-reason "${cr}" is not one of ${OKF_CLOSED_REASONS.join(", ")}`, `use one of the five reasons, or remove the key`);
  }

  // SPEC029 — inline CR references in the body (merges cite with [^CR-####] footnotes).
  const inline = fm.body.match(/\((CR-\d{4})\)/g);
  if (inline) {
    add("SPEC029", e.file, `inline change-request reference${inline.length > 1 ? "s" : ""} ${[...new Set(inline)].join(", ")} in the body`, `cite merged CRs with a [^CR-####] footnote plus a sources entry, not inline`);
  }

  // SPEC031 — description is optional metadata: one line, ≤ ~120 chars,
  // "role; reading hint", never on a Change Request. A missing one is fine.
  const desc = raw.description;
  if (desc !== undefined && desc !== null && desc !== "") {
    const text = String(desc);
    if (isCr) add("SPEC031", e.file, `change request ${e.idName} has a "description"`, `remove it: change requests carry no description`);
    else if (/\n/.test(text.trim())) add("SPEC031", e.file, `"description" spans several lines`, `one line, "role; reading hint" (≤ ~120 characters), never a content summary`);
    else if (text.length > 120) add("SPEC031", e.file, `"description" is ${text.length} characters`, `shorten it to one line of ≤ ~120 characters: "role; reading hint", never a restatement of the body`);
  }
}

// Canonical form of a non-ISO date: a plain YYYY-MM-DD (dates record calendar
// days, required-fields.md), never a timestamp. ONLY string manipulation —
// never Date parsing — so we can't shift the calendar day across a timezone.
// Handles the common "wrong separators / space instead of T" typos; the time
// of a malformed datetime is dropped, its written calendar day kept.
// Ambiguous free-form dates (e.g. "January 6, 2026") return null and are left
// as reported errors rather than silently rewritten to a different day.
function canonicalDate(v) {
  const s = String(v).trim();
  const pad = (x) => String(x).padStart(2, "0");
  // Date only: YYYY-M-D or YYYY/M/D
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  // Datetime: date + (space|T) + HH:MM(:SS)?(.sss)? with optional trailing Z.
  // Kept: the calendar day as written (no timezone shift); dropped: the time.
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(\.\d+)?Z?$/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  return null;
}

// Replace the value of a scalar field within the frontmatter block. Returns the
// new content, or null if there is no frontmatter or the field line is absent
// (we never insert a missing field — that would be a guess).
function setFrontmatterScalar(content, field, value, quote) {
  const nl = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  if (lines[0] !== "---") return null;
  const rendered = quote ? `'${value}'` : `${value}`;
  const re = new RegExp(`^${field}:\\s`);
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === "---") break;
    if (re.test(lines[i]) || lines[i] === `${field}:`) {
      lines[i] = `${field}: ${rendered}`;
      return lines.join(nl);
    }
  }
  return null;
}

// Apply all attached fixes, grouped by file (one read/write per file). Marks
// each applied issue with issue.fixed = true. Returns the number fixed.
function applyFixes(issues) {
  const byPath = new Map();
  for (const i of issues) {
    if (i.frozen) {
      i.notFixed = "frozen";
      i.hint = `not fixed: the file is frozen (a deprecated spec or a finished change request) and --fix never changes it; report it to the user`;
      continue;
    }
    if (!i.fix) continue;
    if (!byPath.has(i.fix.path)) byPath.set(i.fix.path, []);
    byPath.get(i.fix.path).push(i);
  }
  let fixed = 0;
  for (const [path, list] of byPath) {
    let content;
    try {
      content = readFileSync(path, "utf8");
    } catch {
      continue;
    }
    const applied = [];
    for (const i of list) {
      const next = setFrontmatterScalar(content, i.fix.field, i.fix.value, i.fix.quote);
      if (next !== null && next !== content) {
        content = next;
        applied.push(i);
      }
    }
    if (applied.length) {
      try {
        writeFileSync(path, content);
        for (const i of applied) {
          i.fixed = true;
          fixed++;
        }
      } catch {
        /* leave issues unmarked if the write fails */
      }
    }
  }
  return fixed;
}

// Nearest ancestor feature directory of a requirement (from its root-relative
// path). "features/F-a/.../requirements/R-b" -> "F-a" (the last F before the R).
function structuralParentFeature(rootRel) {
  const segs = rootRel.split("/");
  for (let i = segs.length - 2; i >= 0; i--) {
    const c = classify(segs[i]);
    if (c && c.type === "feature") return c.id;
  }
  return null;
}

// Cut a slug down to the cap on a word boundary, keeping the leading
// hyphen-separated words that fit. The result stays a readable prefix of the
// title instead of a word chopped mid-way, which is what keeps the filename and
// the `title:` recognizable as the same thing in a directory listing.
function shortenSlug(slug, max = MAX_SLUG_LEN) {
  if (slug.length <= max) return slug;
  let out = "";
  for (const word of slug.split("-")) {
    const next = out ? `${out}-${word}` : word;
    if (next.length > max) break;
    out = next;
  }
  // A first word longer than the cap leaves no boundary to cut at.
  return out || slug.slice(0, max).replace(/-+$/, "");
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------
function reportText(result, strict) {
  const { issues, filesChecked } = result;
  const archivedNote = result.archivedIdsScanned
    ? `, plus ${result.archivedIdsScanned} archived ID${result.archivedIdsScanned === 1 ? "" : "s"} reserved`
    : "";
  const remaining = issues.filter((i) => !i.fixed);
  const errors = remaining.filter((i) => i.severity === "error").length;
  const warnings = remaining.filter((i) => i.severity === "warn").length;
  const fixedCount = issues.filter((i) => i.fixed).length;

  const out = [];
  if (issues.length === 0) {
    out.push(`✓ No issues found — checked ${filesChecked} entit${filesChecked === 1 ? "y" : "ies"}${archivedNote}.`);
    emit(out.join("\n") + "\n");
    return { errors, warnings };
  }

  // Group by file; within a file: remaining errors, remaining warnings, then fixed.
  const rank = (i) => (i.fixed ? 2 : i.severity === "error" ? 0 : 1);
  const byFile = new Map();
  for (const i of issues) {
    if (!byFile.has(i.file)) byFile.set(i.file, []);
    byFile.get(i.file).push(i);
  }
  for (const file of [...byFile.keys()].sort()) {
    out.push(file);
    const list = byFile.get(file).sort((a, b) => (rank(a) === rank(b) ? a.rule.localeCompare(b.rule) : rank(a) - rank(b)));
    for (const i of list) {
      const icon = i.fixed ? "✔" : i.severity === "error" ? "✖" : "⚠";
      const tag = i.fixed ? " (fixed)" : i.notFixed ? ` (not fixed: ${i.notFixed})` : "";
      out.push(`  ${icon} ${i.rule} ${i.name}${tag}  ${i.message}`);
      if (!i.fixed) out.push(`      hint: ${i.hint}`);
    }
    out.push("");
  }

  const verdict = errors > 0 || (strict && warnings > 0) ? "FAIL" : "PASS";
  const prefix = fixedCount ? `Fixed ${fixedCount} issue${fixedCount === 1 ? "" : "s"}. ` : "";
  out.push(
    `${prefix}Summary: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}${fixedCount ? " remaining" : ""} across ${byFile.size} file${byFile.size === 1 ? "" : "s"} (${filesChecked} checked${archivedNote})  →  ${verdict}`
  );
  emit(out.join("\n") + "\n");
  return { errors, warnings };
}

function reportJson(result, strict) {
  const { issues, filesChecked, entityCount, archivedIdsScanned } = result;
  const errors = issues.filter((i) => !i.fixed && i.severity === "error").length;
  const warnings = issues.filter((i) => !i.fixed && i.severity === "warn").length;
  const fixed = issues.filter((i) => i.fixed).length;
  const ok = errors === 0 && (!strict || warnings === 0);
  // Drop the internal `fix` descriptor from the emitted issues.
  const clean = issues.map(({ fix, frozen, ...rest }) => rest);
  emit(
    JSON.stringify({ ok, summary: { errors, warnings, fixed, filesChecked, entityCount, archivedIdsScanned }, issues: clean }, null, 2) + "\n"
  );
  return { errors, warnings };
}

// ---------------------------------------------------------------------------
function main() {
  const opts = parseArgs(process.argv.slice(2));

  let root = opts.dir ? resolve(opts.dir) : detectSpeclan(process.cwd()) || resolve("speclan");
  if (!isDir(root)) {
    emit(`ERROR: SPECLAN directory not found: ${root}\n`, 2);
    process.exit(1);
  }

  // Format gate. This checker knows the legacy SPECLAN format only. On any
  // other tree every rule would misfire, and --fix would write legacy keys
  // into OKF files, leaving the tree half-migrated. Refuse instead.
  const st = treeState(root);
  const okf = st.ok && st.data.state === "okf";
  if (okf && opts.fix) {
    const message = "--fix is not available for OKF trees: their frontmatter is written by SPECLAN tools only (the extension, the MCP server, or the plugin's frontmatter helper). Run without --fix to see the issues.";
    if (opts.json) emit(JSON.stringify({ ok: false, error: "FIX_NOT_SUPPORTED_FOR_OKF", state: "okf", message }, null, 2) + "\n");
    else emit(`✖ Not changed: ${message}\n`);
    process.exitCode = 2;
    return;
  }
  if (!st.ok || (st.data.state !== "speclan" && st.data.state !== "empty" && st.data.state !== "okf")) {
    const state = st.ok ? st.data.state : "unknown";
    const message = st.ok
      ? stateGuidance(st.data)
      : `Could not determine the spec tree format (${st.error}: ${st.message}).`;
    if (opts.json) {
      emit(JSON.stringify({ ok: false, error: "UNSUPPORTED_TREE_FORMAT", state, halfMigratedReason: st.ok ? st.data.halfMigratedReason : null, message }, null, 2) + "\n");
    } else {
      emit(`✖ Not checked: the spec tree at ${root} is in state "${state}". This checker checks legacy SPECLAN and OKF trees, not trees in between.\n  ${message}\n`);
    }
    process.exitCode = 2;
    return;
  }

  const result = run(root, okf);
  if (opts.fix) applyFixes(result.issues);
  const { errors, warnings } = opts.json
    ? reportJson(result, opts.strict)
    : reportText(result, opts.strict);

  const fail = errors > 0 || (opts.strict && warnings > 0);
  // Set the code rather than calling process.exit(). The report already goes
  // out through emit() (synchronous), so this is belt and braces: anything
  // still queued on an async stream gets flushed before the process ends.
  process.exitCode = fail ? 1 : 0;
}

main();
