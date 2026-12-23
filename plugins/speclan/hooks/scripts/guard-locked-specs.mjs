#!/usr/bin/env node
// Guard SPECLAN spec trees from writes that would break them (PreToolUse, Write|Edit).
//
// Every spec write is decided by SPECLAN's own write check
// (`spec-frontmatter.mjs validate-write`) on the text the file will hold.
//
// 0. Format guard. Applies to spec content under goals/, features/ and
//    templates/ of any spec root, and to the root index.md (the marker):
//    - no tree yet, or an empty tree → refuse a new entity file and point at
//      `spec-frontmatter.mjs init-tree`, which starts the tree in OKF (marker
//      first); a hand-written marker is refused;
//    - half-migrated / update-required → refuse (the extension's own refusal text);
//    - okf → the verdict of `spec-frontmatter.mjs validate-write` on the text the
//      file will hold: SPECLAN's own governance (status pair, history, locks,
//      freeze, reserved files, marker keys, CR finishing, checkbox and trust
//      rules). Fails closed on any helper error;
//    - speclan → the same validate-write verdict with SPECLAN's legacy rules
//      (lock zones, freeze, CR-only body changes on locked specs, status moves,
//      no OKF content and no OKF marker in a legacy tree).
// Fails closed: if the tree state cannot be determined, a spec write is refused.
// If this script itself crashes, times out or cannot start (no node), hooks.json
// makes that a refusal too: `onFailure: "block"`, from Claude Code 2.1.295 on. Its
// `if` rules limit this to paths under speclan/ or .speclan/, the ROOT_BASENAMES
// of spec-tree.mjs: keep the two in step. A Write needs its own `Write(...)` rule;
// `Edit(...)` matches only the Edit tool.
//
// The text checked is the text the file will hold: an Edit with an empty
// old_string creates or fills the file with new_string; CRLF files are matched
// with LF strings (as Claude Code's Edit does); an old_string that is not on
// disk is refused. Paths are resolved to their on-disk spelling (symlinked
// roots, case variants). After validate-write allows a write, a text SPECLAN
// cannot decode (e.g. `---js`) is refused, and in legacy trees a status the
// product does not spell (e.g. "Released") is refused (stopgap, see below).

import { readFileSync } from "node:fs";
import {
  FRONTMATTER_HELPER,
  rootForPath,
  isWriteScoped,
  isEntityWrite,
  isDir,
  treeState,
  stateGuidance,
  validateWrite,
} from "../../scripts/lib/spec-tree.mjs";

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
      systemMessage: reason,
    }) + "\n"
  );
  process.exit(0);
}

// Read hook input from stdin
let toolName = "";
let toolInput = {};
try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  toolName = input?.tool_name ?? "";
  toolInput = input?.tool_input ?? {};
} catch (e) {
  // The write target is unknown: refuse. Exit 2 blocks on every Claude Code version.
  process.stderr.write(`BLOCKED: the SPECLAN write guard could not read its hook input (${e.message}).\n`);
  process.exit(2);
}
const filePath = toolInput.file_path ?? toolInput.path ?? "";

// Guarded: spec content under goals/, features/ and templates/ of a spec root,
// and the root index.md (the OKF marker decides the tree's format, so writing,
// changing or removing it flips the tree's state). Root docs, .local/ and
// artifacts/ are out of scope, as in the extension.
const loc = rootForPath(filePath);
const isMarkerFile = loc?.rel === "index.md";
if (!loc || (!isWriteScoped(loc.rel) && !isMarkerFile)) {
  process.exit(0);
}

// The text the file will hold after this tool call; undefined when the tool
// call fails by itself (an Edit with a non-empty old_string on a missing file).
// An Edit with an empty old_string creates the file, or fills an empty one,
// with new_string: that text is what gets checked.
function resultingText() {
  if (toolName === "Write") return toolInput.content ?? "";
  if (toolName === "Edit") {
    const oldS = toolInput.old_string ?? "";
    const newS = toolInput.new_string ?? "";
    if (oldS === "") return newS;
    let current = null;
    try {
      current = readFileSync(loc.file, "utf8");
    } catch {
      current = null;
    }
    if (current === null) return undefined;
    // Claude Code's Edit matches CRLF files with LF strings: compare and
    // replace on LF text, then restore the file's line endings.
    const crlf = current.includes("\r\n");
    const cur = crlf ? current.replace(/\r\n/g, "\n") : current;
    const o = crlf ? oldS.replace(/\r\n/g, "\n") : oldS;
    const n = crlf ? newS.replace(/\r\n/g, "\n") : newS;
    if (!cur.includes(o)) {
      deny(
        `BLOCKED: the Edit's old_string does not occur in ${loc.file} as it is on disk, so the SPECLAN write check cannot tell what the edit would produce. ` +
          `Re-read the file and retry with its exact text.`
      );
    }
    let result = toolInput.replace_all ? cur.split(o).join(n) : cur.replace(o, () => n);
    if (crlf) result = result.replace(/\n/g, "\r\n");
    return result;
  }
  return null;
}

// --- Guard 0: tree format and state ---
// Writing the marker is starting or converting a tree: treated like an entity write.
const entityWrite = isEntityWrite(loc.rel) || isMarkerFile;
if (!isDir(loc.root)) {
  if (entityWrite) deny(`BLOCKED: ${stateGuidance({ state: "none" })}`);
  process.exit(0);
}

const res = treeState(loc.root);
if (!res.ok) {
  deny(
    `BLOCKED: could not determine the format of the spec tree at ${loc.root} (${res.error}: ${res.message}). ` +
      `Spec writes are refused until the tree can be classified.`
  );
}
const state = res.data.state;

if (state === "empty") {
  if (entityWrite) deny(`BLOCKED: ${stateGuidance(res.data)}`);
  process.exit(0);
}
if (state === "okf" || state === "speclan") {
  // Every decision is SPECLAN's own (validate-write), in both formats: the OKF
  // rules in OKF trees, the legacy rules (lock zones, freeze, CR-only body
  // changes on locked specs, no OKF content, no marker) in legacy trees. The hook cannot know the
  // user's intent, so it never passes --user-instructed: steps that need an
  // explicit instruction go through the helper commands (set-status,
  // finalise-cr), which write the file themselves.
  const text = resultingText();
  if (text === null || text === undefined) process.exit(0); // not a write, or an Edit that fails by itself
  const v = validateWrite({ file: loc.file, text, tool: toolName, root: loc.root });
  if (!v.ok) {
    deny(`BLOCKED: the SPECLAN write check failed (${v.error}: ${v.message}). Spec writes are refused until it can run.`);
  }
  if (!v.data.allowed) {
    const legacy = state === "speclan";
    let hint = {
      TREE_NOT_INITIALISED: ` Start the tree with: node "${FRONTMATTER_HELPER}" init-tree --root ${loc.root}`,
      STATUS_TRANSITION_INVALID: ` Change statuses with node "${FRONTMATTER_HELPER}" set-status, never by hand.`,
      STATUS_SWITCH_WITHOUT_HISTORY: ` Change statuses with node "${FRONTMATTER_HELPER}" set-status, never by hand.`,
      STATUS_PAIR_INCONSISTENT: ` Change statuses with node "${FRONTMATTER_HELPER}" set-status, never by hand.`,
      NOT_INSTRUCTED: legacy
        ? ` Only on the user's explicit instruction, via node "${FRONTMATTER_HELPER}" set-status --user-instructed.`
        : ` Only on the user's explicit instruction, via node "${FRONTMATTER_HELPER}" set-status --user-instructed (or finalise-cr for CRs).`,
      CR_FINISH_BY_HAND: legacy
        ? " In a legacy tree, merge or close the CR in the SPECLAN extension or through the SPECLAN MCP server (speclan_transition); the plugin has no legacy CR merge (finalise-cr is OKF-only)."
        : ` Finish a CR only with node "${FRONTMATTER_HELPER}" finalise-cr, on the user's explicit instruction.`,
      KIND_CHANGED: " A spec keeps its type. Don't retype, move or rename it to get around a lock; tell the user what you wanted to change.",
      LOCKED_CONTENT_CHANGE: ` New behaviour: add it as a draft child (node "${FRONTMATTER_HELPER}" render-new --type requirement --parent <ID>, or --type feature). Agreed text that must change: file a Change Request (node "${FRONTMATTER_HELPER}" render-new --type changeRequest --parent <ID>). A spelling fix passes only word for word (each fixed word ≥4 letters, at most 2 letter edits, no negation or modal word, punctuation unchanged); a wider repair or a fan-out that is refused: tell the user.`,
    }[v.data.code] ?? "";
    // A locked Change Request gets no CR and no draft child: its text and its
    // governed keys (parentId, changeType, title, ...) no longer change.
    if (v.data.code === "LOCKED_CONTENT_CHANGE" && v.data.kind === "changeRequest") {
      const close = legacy
        ? "close the old CR as superseded in the SPECLAN extension"
        : `close the old CR with node "${FRONTMATTER_HELPER}" finalise-cr <CR file> --outcome closed --closed-reason superseded --superseded-by <new CR-####> --by "claude-code/<model>" --user-instructed`;
      hint =
        ` This is a locked Change Request: its agreed text and its parentId, parentType, changeType and title no longer change, and a CR never gets a CR or a draft child. ` +
        `To change what it asks for, ask the user; with their go-ahead, file a new CR on the parent (node "${FRONTMATTER_HELPER}" render-new --type changeRequest --parent <ID>), then ${close}. ` +
        `A missing parentId or changeType on a locked CR is not filled in by hand: report it to the user. ` +
        `Checkbox ticks and content-neutral repairs stay direct; a spelling fix passes only word for word (each fixed word ≥4 letters, at most 2 letter edits, no negation or modal word, punctuation unchanged).`;
    }
    deny(`BLOCKED (${v.data.code}): ${v.data.reason}${hint}`);
  }
  process.exit(0);
}
// half-migrated, update-required
deny(`BLOCKED: ${stateGuidance(res.data)}`);
