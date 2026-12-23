#!/usr/bin/env node
// Detect SPECLAN directory in a project
//
// Usage: node detect-speclan.mjs [--state] [start_directory]
//   Prints the speclan directory path to stdout, exits 1 if not found.
//   --state  print the tree's format verdict instead (one JSON line, the
//            SPECLAN extension's own detection): state is speclan | okf |
//            empty | half-migrated | update-required.
//
// Shell usage: SPECLAN_ROOT=$(node detect-speclan.mjs)
//
// Searches speclan, specs/speclan, .speclan and .specs/speclan from the start
// directory up to the filesystem root. A directory counts as a spec root when
// it has goals/ or features/, or the OKF marker index.md (a new OKF tree may
// have nothing else yet). Symlinked roots are followed.

import { findSpeclanRoot, treeState } from "../../../scripts/lib/spec-tree.mjs";

const args = process.argv.slice(2);
const wantState = args.includes("--state");
const start = args.find((a) => a !== "--state") || ".";

const result = findSpeclanRoot(start);
if (!result) {
  process.stderr.write("No SPECLAN directory found\n");
  process.exit(1);
}
if (wantState) {
  const res = treeState(result);
  process.stdout.write(JSON.stringify(res) + "\n");
  process.exit(res.ok ? 0 : 1);
}
process.stdout.write(`${result}\n`);
