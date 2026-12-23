// Shared spec-tree helpers for the speclan plugin (hooks and skill scripts).
//
// One place for: finding a SPECLAN spec root, mapping a file path to the root
// it belongs to, and asking the vendored detector (../spec-tree-state.mjs, a
// bundle of the SPECLAN extension's own format detection) for the tree's
// format state. Every format decision in the plugin goes through here so the
// plugin and the extension can never disagree about what a tree is.
//
// Zero external dependencies — Node built-ins only.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const PLUGIN_ROOT = resolve(HERE, "..", "..");
const DETECTOR = join(HERE, "..", "spec-tree-state.mjs");

// Where a spec root may live, relative to a project directory. Entries may be
// symlinks (a repo-root "speclan" pointing into a spec submodule): statSync
// follows them.
export const SPECLAN_DIR_NAMES = ["speclan", "specs/speclan", ".speclan", ".specs/speclan"];

// Directory names that end a spec root path (the last segment of the entries above).
const ROOT_BASENAMES = new Set(["speclan", ".speclan"]);

// Top-level directories whose content is spec content (same scope as
// SPECLAN's own write check).
const SCOPED_TOP_DIRS = new Set(["goals", "features", "templates"]);

export function pluginVersion() {
  try {
    return JSON.parse(readFileSync(join(PLUGIN_ROOT, ".claude-plugin", "plugin.json"), "utf8")).version || "?";
  } catch {
    return "?";
  }
}

export function isDir(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

// A directory counts as a spec root when it holds a root index.md (the OKF
// marker — an OKF tree may have nothing else yet) or a goals/ or features/
// directory (legacy and populated trees).
export function looksLikeSpecRoot(dir) {
  return (
    isDir(dir) &&
    (isFile(join(dir, "index.md")) || isDir(join(dir, "features")) || isDir(join(dir, "goals")))
  );
}

// Walk up from startDir and return the first spec root found, or null.
export function findSpeclanRoot(startDir = ".") {
  let current;
  try {
    current = resolve(startDir);
  } catch {
    return null;
  }
  while (true) {
    for (const name of SPECLAN_DIR_NAMES) {
      const candidate = join(current, name);
      if (looksLikeSpecRoot(candidate)) return candidate;
    }
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

// The on-disk spelling of a path, existing or not: the nearest existing
// ancestor (the path itself when it exists) through realpathSync.native, which
// follows symlinks and, on case-insensitive file systems, returns the case
// stored on disk; then the not-yet-existing segments unchanged.
export function canonical(p) {
  try {
    let base = resolve(p);
    const rest = [];
    while (!existsSync(base)) {
      const parent = dirname(base);
      if (parent === base) return resolve(p);
      rest.unshift(basename(base));
      base = parent;
    }
    return join(realpathSync.native(base), ...rest);
  } catch {
    return resolve(p);
  }
}

// The spec root a file path belongs to — whether or not that root exists yet,
// because the first write into a project with no tree must be caught too.
// Returns { root, rel, file } (rel: POSIX path relative to root; file: the path
// to read and to hand to the helper, below `root`) or null when the path is
// not under any spec root location. Paths are compared in their on-disk
// spelling (canonical), so a symlinked root reached through its real path, a
// case variant on a case-insensitive file system, and a file symlink pointing
// into the tree are found too. A file symlink inside the tree that points
// elsewhere is judged where it sits (its directory resolved, its name kept).
export function rootForPath(filePath, projectDir = process.env.CLAUDE_PROJECT_DIR || ".") {
  if (!filePath) return null;
  const abs = isAbsolute(filePath) ? filePath : resolve(projectDir, filePath);
  const full = canonical(abs);
  const linkKept = join(canonical(dirname(abs)), basename(abs));
  for (const cabs of full === linkKept ? [full] : [full, linkKept]) {
    const loc = locate(cabs, projectDir);
    if (loc) return loc;
  }
  return null;
}

function locate(cabs, projectDir) {
  // 1. The nearest ancestor directory named like a spec root that actually is
  //    one (a repo that happens to be called "speclan" is not a spec root).
  let dir = dirname(cabs);
  while (true) {
    if (ROOT_BASENAMES.has(basename(dir)) && looksLikeSpecRoot(dir)) return { root: dir, rel: toRel(dir, cabs), file: cabs };
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  // 2. A project-relative root location, existing or not (the first write into
  //    a project with no tree yet lands here). The project's own spelling of
  //    the root is kept (e.g. proj/speclan, even when it is a symlink), because
  //    the helper expects a root named speclan.
  for (const name of SPECLAN_DIR_NAMES) {
    const root = resolve(projectDir, name);
    const croot = canonical(root);
    if (isInside(croot, cabs)) {
      const rel = toRel(croot, cabs);
      return { root, rel, file: join(root, ...rel.split("/")) };
    }
  }
  return null;
}

function toRel(root, abs) {
  return relative(root, abs).split(sep).join("/");
}

function isInside(root, abs) {
  const rel = relative(root, abs);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

// Same scope as SPECLAN: under goals/, features/ or templates/, and no
// `artifacts`, `.` or `..` segment. The root index.md, vision.md, mission.md,
// CLAUDE.md, AGENTS.md, .local/ and every artifacts/ folder are out of scope.
export function isWriteScoped(rel) {
  const segments = rel.split("/");
  if (!SCOPED_TOP_DIRS.has(segments[0])) return false;
  return !segments.some((s) => s === "artifacts" || s === "." || s === "..");
}

// A spec entity file write: write-scoped, a .md file below a top directory.
export function isEntityWrite(rel) {
  return isWriteScoped(rel) && rel.endsWith(".md") && rel.split("/").length >= 2;
}

// Timeouts: the write guard (PreToolUse) runs treeState, validateWrite and
// readText in turn, so DETECTOR_TIMEOUT_MS * 2 + HELPER_TIMEOUT_MS plus Node
// start-up must stay below the PreToolUse hook timeout in hooks/hooks.json
// (a hook killed by its timeout does not block the write).
const DETECTOR_TIMEOUT_MS = 4000;
const HELPER_TIMEOUT_MS = 8000;

function runDetector(args, input) {
  const res = spawnSync(process.execPath, [DETECTOR, ...args], {
    input,
    encoding: "utf8",
    timeout: DETECTOR_TIMEOUT_MS,
    maxBuffer: 16 * 1024 * 1024,
  });
  const nodeHint = ` The format detector needs Node.js 20 or later (running ${process.version}).`;
  if (res.error) return { ok: false, error: "DETECTOR_FAILED", message: String(res.error.message || res.error) + nodeHint };
  try {
    return JSON.parse(res.stdout.trim().split("\n").pop());
  } catch {
    return {
      ok: false,
      error: "DETECTOR_FAILED",
      message: `spec-tree-state produced no result (exit ${res.status})${res.stderr ? `: ${res.stderr.trim().slice(0, 300)}` : ""}.${nodeHint}`,
    };
  }
}

// Tree state: { ok:true, data:{ root, state, halfMigratedReason, writesBlocked,
// counts, marker, message } } or { ok:false, error, message }.
// state: speclan | okf | empty | half-migrated | update-required.
export function treeState(root) {
  return runDetector([root]);
}

// Format of one file's text, by the extension's rule: speclan | okf | neither.
export function classifyText(text) {
  const res = runDetector(["--classify", "-"], text);
  return res.ok ? res.data.format : null;
}

// The SPECLAN frontmatter helper (spec-frontmatter.mjs): every frontmatter
// decision comes from the product's own code. validateWrite returns the verdict
// for a resulting text: { ok:true, data:{allowed, code, reason, format,
// treeState, kind, zone, exemption, warnings} } or { ok:false, error, message }.
export const FRONTMATTER_HELPER = join(HERE, "..", "spec-frontmatter.mjs");
export function validateWrite({ file, text, tool, root, by = "claude-code/agent" }) {
  const args = [FRONTMATTER_HELPER, "validate-write", "--file", file, "--new", "-", "--by", by];
  if (tool === "Write" || tool === "Edit") args.push("--tool", tool);
  if (root) args.push("--root", root);
  const res = spawnSync(process.execPath, args, { input: text, encoding: "utf8", timeout: HELPER_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 });
  if (res.error) return { ok: false, error: "HELPER_FAILED", message: String(res.error.message || res.error) };
  try {
    return JSON.parse(res.stdout.trim().split("\n").pop());
  } catch {
    return { ok: false, error: "HELPER_FAILED", message: `no JSON from spec-frontmatter (exit ${res.status}): ${(res.stderr || "").trim().slice(0, 300)}` };
  }
}

// Parsed frontmatter of one text or many files, by the product's own reader
// (spec-tree-state --read / --read-many). Each record: { path, ok, format, raw,
// yamlReadingDifferences, decoded, lifecycle, parseError, decodeError,
// bodyOffset } or { path, ok:false, error, message }. Status decisions use
// `lifecycle` (never raw.status: in OKF that is the derived value).
export function readText(text) {
  const res = runDetector(["--read", "-"], text);
  return res.ok ? res.data : null;
}

export function readMany(paths) {
  const out = new Map();
  if (paths.length === 0) return out;
  const res = spawnSync(process.execPath, [DETECTOR, "--read-many", "-"], {
    input: paths.join("\n") + "\n",
    encoding: "utf8",
    timeout: 60000,
    maxBuffer: 512 * 1024 * 1024,
  });
  if (res.error || res.status !== 0) {
    throw new Error(`spec-tree-state --read-many failed (exit ${res.status}): ${res.error?.message || res.stderr?.trim().slice(0, 300) || "no output"}`);
  }
  let done = false;
  for (const line of res.stdout.split("\n")) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    if (rec.done !== undefined) done = true;
    else out.set(rec.path, rec);
  }
  if (!done) throw new Error("spec-tree-state --read-many ended without its final line");
  return out;
}

// The lifecycle status of a read record, or "" when unreadable or absent.
export function lifecycleOf(rec) {
  return rec?.ok && rec.lifecycle?.kind === "ok" && rec.lifecycle.status ? rec.lifecycle.status : "";
}

// Names of the tree's agent rule files (CLAUDE.md, AGENTS.md) that are unchanged
// copies from an older SPECLAN. Best effort: [] when the check cannot run.
export function outdatedRules(root) {
  try {
    const out = spawnSync(process.execPath, [FRONTMATTER_HELPER, "rules-upgrade", "--root", root, "--check"], {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const files = JSON.parse(out.stdout).data?.files ?? [];
    return files.filter((f) => f.state === "outdated").map((f) => basename(f.path));
  } catch {
    return [];
  }
}

// Plain-language guidance per state, shared by the SessionStart hook, the
// write guard and the skill scripts. The extension's own refusal text
// (data.message) is used verbatim for the blocked states.
export function stateGuidance(data) {
  const v = pluginVersion();
  switch (data.state) {
    case "okf":
      return (
        `This spec tree is in the OKF v0.3 format. Follow skills/speclan-format/references/okf-keys.md, and never compose frontmatter by hand: ` +
        `create specs with spec-frontmatter.mjs render-new --write, change statuses with set-status, run stamp-generated after body edits, ` +
        `and merge or close CRs with finalise-cr. Every spec write is checked against SPECLAN's own rules.`
      );
    case "half-migrated":
      return (
        `${data.message || "The spec tree mixes the SPECLAN and OKF formats; spec writes are refused."} ` +
        `In VS Code, run "SPECLAN: Complete OKF Migration" — it also repairs a tree that an older plugin version made half-migrated.`
      );
    case "update-required":
      return `${data.message || "The spec tree declares a format this tooling does not know; spec writes are refused."} Update the speclan plugin.`;
    case "empty":
    case "none":
      return (
        `No SPECLAN spec tree exists here yet${data.state === "empty" ? " (the tree is empty)" : ""}. If the user wants one, start it in the OKF format with ` +
        `node "${FRONTMATTER_HELPER}" init-tree --root <project>/speclan (it writes the marker index.md and the agent rule files), ` +
        `then create specs with render-new. Never write the marker or spec frontmatter by hand.`
      );
    default:
      return "";
  }
}

// Last observed tree state per project, so the after-Bash check reports state
// *changes* (and not the same blocked state on every command). Kept in a private
// folder of the user (the plugin's data folder when Claude Code names it), never in
// the shared temp dir, where another user could plant a link or a false state.
// Losing it only means one repeated report.
const KNOWN_STATES = new Set(["none", "empty", "speclan", "okf", "half-migrated", "update-required"]);

function stateFile(projectDir) {
  const key = createHash("sha256").update(resolve(projectDir)).digest("hex").slice(0, 32);
  const base = process.env.CLAUDE_PLUGIN_DATA || join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "speclan-plugin");
  return join(base, "tree-state", `${key}.json`);
}

export function loadLastState(projectDir) {
  try {
    const r = JSON.parse(readFileSync(stateFile(projectDir), "utf8"));
    if (!KNOWN_STATES.has(r?.state) || !(r.root === null || typeof r.root === "string")) return null;
    return { root: r.root, state: r.state };
  } catch {
    return null;
  }
}

export function saveLastState(projectDir, record) {
  try {
    const f = stateFile(projectDir);
    mkdirSync(dirname(f), { recursive: true, mode: 0o700 });
    writeFileSync(f, JSON.stringify(record) + "\n", { mode: 0o600 });
  } catch {
    // best effort
  }
}

export { existsSync };
