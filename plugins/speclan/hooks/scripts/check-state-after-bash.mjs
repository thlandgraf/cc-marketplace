#!/usr/bin/env node
// After a Bash command that may have touched spec files, re-check the spec
// tree's format state (PostToolUse, Bash).
//
// The PreToolUse write guard only sees Write and Edit. A shell command (cp,
// sed -i, a heredoc, a converter script) can still put a legacy file into an
// OKF tree, add or remove the OKF marker, or start a new legacy tree. This
// cannot be prevented before the fact, so it is detected right after, by
// comparing against the last observed state (seeded at SessionStart):
// - the tree became write-blocked (half-migrated / update-required), or
// - a tree that did not exist or was empty is now a legacy tree (owner
//   rule: new trees start in OKF, through spec-frontmatter.mjs init-tree).
// Then Claude is told to stop and tell the user. A state that was already
// blocked before the command is not blamed on it again.
//
// Cheap filter first: only commands that mention a spec path run the detector.

import { readFileSync } from "node:fs";
import {
  findSpeclanRoot,
  treeState,
  stateGuidance,
  loadLastState,
  saveLastState,
} from "../../scripts/lib/spec-tree.mjs";

let command = "";
try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  command = String(input?.tool_input?.command ?? "");
} catch {
  process.exit(0);
}

if (!/speclan|features\/|goals\/|templates\/|change-requests|index\.md/.test(command)) process.exit(0);

const projectDir = process.env.CLAUDE_PROJECT_DIR || ".";
const prev = loadLastState(projectDir);
const root = findSpeclanRoot(projectDir);

let now;
if (!root) {
  now = { root: null, state: "none" };
} else {
  const res = treeState(root);
  if (!res.ok) process.exit(0);
  now = { root, state: res.data.state, data: res.data };
}
saveLastState(projectDir, { root: now.root, state: now.state });

const changed = !prev || prev.state !== now.state || prev.root !== now.root;
if (!changed) process.exit(0);

let text = null;
if (now.data?.writesBlocked) {
  text =
    `WARNING: after this command the spec tree at ${now.root} is ${now.state}` +
    `${now.data.halfMigratedReason ? ` (${now.data.halfMigratedReason})` : ""}` +
    `${prev ? ` (it was ${prev.state} before)` : ""}. ${stateGuidance(now.data)}`;
} else if (now.state === "speclan" && prev && (prev.state === "none" || prev.state === "empty")) {
  text =
    `WARNING: this command started a legacy-format SPECLAN tree at ${now.root} (it was ${prev.state} before). ` +
    `New spec trees start in the OKF format: remove what this command created and start the tree with spec-frontmatter.mjs init-tree instead, if the user wants one.`;
}
if (!text) process.exit(0);

text += ` Stop writing spec files and tell the user. If this command created or changed spec files, list them so the user can review or revert them.`;
process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: text },
    systemMessage: text,
  }) + "\n"
);
