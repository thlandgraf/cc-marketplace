#!/usr/bin/env node
// SPECLAN Context Detection Hook
// Runs at session start to detect speclan directory and installed plugins
//
// Outputs context information for Claude and persists environment variables
//
// Minimal error handling - hooks must not fail on "not found" conditions

import {
  readdirSync,
  readFileSync,
  statSync,
  appendFileSync,
} from "node:fs";
import { resolve, join, dirname } from "node:path";
import { homedir } from "node:os";
import { FRONTMATTER_HELPER, findSpeclanRoot, treeState, stateGuidance, saveLastState, outdatedRules } from "../../scripts/lib/spec-tree.mjs";

const PROJECT_DIR = process.env.CLAUDE_PROJECT_DIR || ".";

// --- Detection helpers ---

function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function checkPluginInstalled(pluginName) {
  const pluginDirs = [
    join(homedir(), ".claude", "plugins"),
    join(homedir(), ".claude-plugins"),
    ".claude-plugins",
  ];
  return pluginDirs.some((pdir) => isDir(join(pdir, pluginName)));
}

// Recursively collect regular files under dir (follows symlinked directories)
function walkFiles(dir) {
  const results = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    let isDirectory = entry.isDirectory();
    let isFile = entry.isFile();
    if (entry.isSymbolicLink()) {
      try {
        const st = statSync(path);
        isDirectory = st.isDirectory();
        isFile = st.isFile();
      } catch {
        continue;
      }
    }
    if (isDirectory) results.push(...walkFiles(path));
    else if (isFile) results.push(path);
  }
  return results;
}

// Spec entity files: goals/ and features/ only, never templates/, _archived/
// or dot-directories, and only files named like an entity (G-###, F-/R-/CR-####).
const ENTITY_FILE = /^(G-\d{3}|F-\d{4}|R-\d{4}|CR-\d{4})-[^/]*\.md$/;
function entityFiles(speclanDir) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      let isDirectory = entry.isDirectory();
      let isFile = entry.isFile();
      if (entry.isSymbolicLink()) {
        try {
          const st = statSync(path);
          isDirectory = st.isDirectory();
          isFile = st.isFile();
        } catch {
          continue;
        }
      }
      if (isDirectory) {
        if (entry.name === "templates" || entry.name === "_archived" || entry.name.startsWith(".")) continue;
        walk(path);
      } else if (isFile && ENTITY_FILE.test(entry.name)) out.push(path);
    }
  };
  walk(join(speclanDir, "goals"));
  walk(join(speclanDir, "features"));
  return out;
}

function countByStatus(files, status, key = "status") {
  // Count entity files whose leading frontmatter has "<key>: <status>". In an
  // OKF tree the lifecycle lives in x-speclan-status; its plain `status` is
  // the derived OKF value (draft|stable|deprecated).
  // Values may be quoted ("released") or carry a trailing comment.
  const re = new RegExp(`^${key}:[ \\t]*["']?${status}["']?(?:[ \\t]|#|$)`);
  let count = 0;
  for (const file of files) {
    let content;
    try {
      content = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const lines = content.split(/\r?\n/);
    if (lines[0] !== "---") continue;
    for (let i = 1; i < lines.length && lines[i] !== "---"; i++) {
      if (re.test(lines[i])) count++;
    }
  }
  return count;
}

// --- Main detection ---

const outputLines = [];
const envLines = [];

// Detect SPECLAN directory by walking up from the project directory. A root
// counts when it has goals/ or features/, or the OKF marker index.md.
const speclanDir = findSpeclanRoot(PROJECT_DIR);
const current = speclanDir ? dirname(speclanDir) : resolve(PROJECT_DIR);

if (speclanDir) {
  // Persist to environment
  envLines.push(`export SPECLAN_DIR="${speclanDir}"`);

  // Format state, exactly as the SPECLAN extension computes it.
  const res = treeState(speclanDir);
  const state = res.ok ? res.data.state : "unknown";
  // Baseline for the after-Bash state check.
  saveLastState(PROJECT_DIR, { root: speclanDir, state });
  envLines.push(`export SPECLAN_TREE_STATE="${state}"`);

  // Count by status
  const statusKey = state === "okf" ? "x-speclan-status" : "status";
  const files = entityFiles(speclanDir);
  const draft = countByStatus(files, "draft", statusKey);
  const review = countByStatus(files, "review", statusKey);
  const approved = countByStatus(files, "approved", statusKey);

  outputLines.push(
    `SPECLAN Project, format: ${state} (${draft} draft, ${review} review, ${approved} approved)`
  );
  if (!res.ok) {
    outputLines.push(
      `WARN: could not determine the spec tree format (${res.error}: ${res.message}). Spec writes will be refused.`
    );
  } else if (state !== "speclan") {
    outputLines.push(`NOTE: ${stateGuidance(res.data)}`);
  }

  // Rule files that an older SPECLAN installed in the tree (never changed here).
  const rules = res.ok && !res.data.writesBlocked ? outdatedRules(speclanDir) : [];
  if (rules.length) {
    outputLines.push(
      `NOTE: ${rules.join(" and ")} in the spec tree come from an older SPECLAN; where they differ, this plugin's rules win. ` +
        `If the user asks to refresh them: node "${FRONTMATTER_HELPER}" rules-upgrade --root "${speclanDir}" --user-instructed`
    );
  }

  // Check if rules file is installed
  const rulesFound = [
    join(PROJECT_DIR, ".claude", "rules"),
    join(current, ".claude", "rules"),
  ].some((rulesDir) => {
    let entries;
    try {
      entries = readdirSync(rulesDir);
    } catch {
      return false;
    }
    return entries.some((n) => n.startsWith("speclan") && n.endsWith(".md"));
  });
  if (!rulesFound) {
    outputLines.push(
      "WARN: No .claude/rules/speclan.md found. Add a path-restricted rules file for SPECLAN format guidance."
    );
  }

  envLines.push(`export SPECLAN_DRAFT_COUNT="${draft}"`);
  envLines.push(`export SPECLAN_REVIEW_COUNT="${review}"`);
  envLines.push(`export SPECLAN_APPROVED_COUNT="${approved}"`);

  // Check optional plugin dependencies
  envLines.push(
    `export SPECLAN_HAS_SPECKIT="${checkPluginInstalled("speckit")}"`
  );
  envLines.push(
    `export SPECLAN_HAS_FEATURE_DEV="${checkPluginInstalled("feature-dev")}"`
  );

  // Check for BMAD-METHOD installation
  if (isDir(join(PROJECT_DIR, "_bmad")) && isDir(join(PROJECT_DIR, "_bmad", "bmm"))) {
    envLines.push(`export SPECLAN_HAS_BMAD="true"`);
    // Check for existing BMAD planning artifacts
    const artifactsDir = join(PROJECT_DIR, "_bmad-output", "planning-artifacts");
    const hasPrd =
      isDir(artifactsDir) &&
      walkFiles(artifactsDir).some((f) => {
        const name = f.split("/").pop().toLowerCase();
        return name.startsWith("prd") && name.endsWith(".md");
      });
    envLines.push(`export SPECLAN_BMAD_HAS_PRD="${hasPrd}"`);
  } else {
    envLines.push(`export SPECLAN_HAS_BMAD="false"`);
    envLines.push(`export SPECLAN_BMAD_HAS_PRD="false"`);
  }
}

if (!speclanDir) saveLastState(PROJECT_DIR, { root: null, state: "none" });

// Persist environment variables if CLAUDE_ENV_FILE is available
if (process.env.CLAUDE_ENV_FILE && envLines.length > 0) {
  try {
    appendFileSync(process.env.CLAUDE_ENV_FILE, envLines.join("\n") + "\n");
  } catch {
    // Hooks must not fail on env persistence problems
  }
}

// Output context for Claude as systemMessage JSON
if (outputLines.length > 0) {
  process.stdout.write(
    JSON.stringify(
      {
        continue: true,
        suppressOutput: false,
        systemMessage: outputLines.join("\n"),
        // systemMessage is shown to the user only; additionalContext is what
        // Claude sees, and the format note must reach Claude.
        hookSpecificOutput: {
          hookEventName: "SessionStart",
          additionalContext: outputLines.join("\n"),
        },
      },
      null,
      2
    ) + "\n"
  );
} else {
  process.stdout.write(
    JSON.stringify({ continue: true, suppressOutput: true }, null, 2) + "\n"
  );
}
