// Format guard and dual-format tests (plugin 1.0). Run: node --test plugins/speclan/test/format-guard.test.mjs
//
// Builds one throwaway project per spec-tree state in the OS temp dir and
// drives the hooks and scripts exactly as Claude Code does (JSON on stdin,
// CLAUDE_PROJECT_DIR in the environment). Never touches a real spec tree.
//
// Invariant checked throughout: a write the guard allows never moves a tree
// out of its format (never half-migrated). OKF writes are judged by SPECLAN's
// own validate-write; legacy writes by the legacy guards; half-migrated and
// update-required trees refuse every spec write.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, readdirSync, cpSync, symlinkSync, realpathSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GUARD = join(PLUGIN, "hooks/scripts/guard-locked-specs.mjs");
const AFTER_BASH = join(PLUGIN, "hooks/scripts/check-state-after-bash.mjs");
const SESSION = join(PLUGIN, "hooks/scripts/detect-context.mjs");
const CHECK_TREE = join(PLUGIN, "skills/check-speclan-tree/scripts/check-tree.mjs");
const DETECT = join(PLUGIN, "skills/speclan-format/scripts/detect-speclan.mjs");
const STATE = join(PLUGIN, "scripts/spec-tree-state.mjs");
const QUERY = join(PLUGIN, "skills/speclan-query/scripts/query.mjs");

const MARKER = `---\nokf_version: "0.3"\ntitle: t specifications\ndescription: 'Test.'\nx-speclan-profile: speclan/0.1\n---\n# Specification Index\n`;
const legacyFeature = (id, status = "draft") =>
  `---\nid: ${id}\ntype: feature\ntitle: A\nstatus: ${status}\nowner: x\ncreated: "2026-01-01"\nupdated: "2026-01-01"\n---\n# A\n`;
const okfFeature = (id, status = "draft", derived = "draft") =>
  `---\nx-speclan-id: ${id}\ntype: Feature\ntitle: A\nstatus: ${derived}\nx-speclan-status: ${status}\nx-speclan-owner: x\nx-speclan-created: "2026-01-01"\nx-speclan-updated: "2026-01-01"\n---\n# A\n`;

// Every hook and script runs with a per-run TMPDIR and plugin data folder (the
// after-Bash state files land there, not in the user's own) and without CLAUDE_ENV_FILE (the
// SessionStart hook would append to the developer's real env file).
const TMP = mkdtempSync(join(tmpdir(), "speclan-test-tmp-"));
const ENV = { ...process.env, TMPDIR: TMP, CLAUDE_PLUGIN_DATA: join(TMP, "data") };
delete ENV.CLAUDE_ENV_FILE;
const envFor = (proj) => ({ ...ENV, CLAUDE_PROJECT_DIR: proj });
function run(args, opts = {}) {
  return spawnSync(process.execPath, args, { ...opts, env: opts.env ?? ENV });
}

const roots = [];
function project(files) {
  const dir = mkdtempSync(join(tmpdir(), "speclan-guard-"));
  roots.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    if (content !== null) writeFileSync(p, content);
  }
  return dir;
}
test.after(() => [...roots, TMP].forEach((d) => rmSync(d, { recursive: true, force: true })));

function runHook(script, proj, input) {
  const r = run([script], {
    input: JSON.stringify(input),
    encoding: "utf8",
    env: envFor(proj),
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
}
const write = (proj, rel, content) =>
  runHook(GUARD, proj, { tool_name: "Write", tool_input: { file_path: join(proj, rel), content } });
const edit = (proj, rel, old_string, new_string, replace_all) =>
  runHook(GUARD, proj, { tool_name: "Edit", tool_input: { file_path: join(proj, rel), old_string, new_string, ...(replace_all ? { replace_all: true } : {}) } });
const denied = (out) => out?.hookSpecificOutput?.permissionDecision === "deny";
const reason = (out) => out?.hookSpecificOutput?.permissionDecisionReason ?? "";
const stateOf = (root) =>
  JSON.parse(run([STATE, root], { encoding: "utf8" }).stdout).data.state;

// The invariant itself: if the guard allows a Write, apply it and re-detect.
// The state must stay the same (never become half-migrated).
function writeAndCheck(proj, rel, content) {
  const root = join(proj, "speclan");
  const before = stateOf(root);
  const out = write(proj, rel, content);
  if (!denied(out)) {
    mkdirSync(dirname(join(proj, rel)), { recursive: true });
    writeFileSync(join(proj, rel), content);
    assert.equal(stateOf(root), before, `allowed write of ${rel} changed the tree state`);
  }
  return out;
}
const session = (proj) => run([SESSION], { encoding: "utf8", env: envFor(proj) });

const F = "speclan/features/F-0100-a/F-0100-a.md";
const NEW = "speclan/features/F-0200-b/F-0200-b.md";

// --- no tree / empty tree (never start a tree) ------

test("no spec root: first entity write is refused, non-spec writes pass", () => {
  const p = project({ "README.md": "x" });
  const out = write(p, NEW, legacyFeature("F-0200"));
  assert.ok(denied(out));
  assert.match(reason(out), /init-tree/);
  assert.equal(write(p, "src/app.ts", "x"), null);
});

test("empty tree: entity write refused, root files allowed", () => {
  const p = project({ "speclan/features/.keep": "" });
  assert.equal(stateOf(join(p, "speclan")), "empty");
  assert.match(reason(write(p, NEW, legacyFeature("F-0200"))), /the tree is empty/);
  assert.equal(write(p, "speclan/vision.md", "# Vision\n"), null);
});

// --- legacy tree ------------------------------------------------------------

test("legacy: new legacy entity allowed, tree stays speclan", () => {
  const p = project({ [F]: legacyFeature("F-0100") });
  assert.equal(writeAndCheck(p, NEW, legacyFeature("F-0200")), null);
  assert.equal(writeAndCheck(p, "speclan/features/F-0100-a/requirements/R-0300-c/R-0300-c.md", legacyFeature("R-0300").replace("feature", "requirement")), null);
});

test("root index.md (the OKF marker) is guarded in every state", () => {
  // no tree: writing the marker would start an OKF tree — refused
  assert.match(reason(write(project({ "README.md": "x" }), "speclan/index.md", MARKER)), /No SPECLAN spec tree exists here yet.*init-tree/);
  // empty tree: same
  assert.match(reason(write(project({ "speclan/features/.keep": "" }), "speclan/index.md", MARKER)), /the tree is empty.*init-tree/);
  // legacy: adding marker keys would make it half-migrated — refused; a plain index.md is fine
  const l = project({ [F]: legacyFeature("F-0100") });
  assert.match(reason(writeAndCheck(l, "speclan/index.md", MARKER)), /MARKER_IN_LEGACY_TREE/);
  assert.equal(writeAndCheck(l, "speclan/index.md", "# Notes\n"), null);
  assert.match(reason(edit(l, "speclan/index.md", "# Notes", "---\nx-speclan-profile: speclan/0.1\n---\n# Notes")), /MARKER_IN_LEGACY_TREE/);
  // okf_version alone is no marker for SPECLAN: allowed, the tree stays legacy
  assert.equal(writeAndCheck(l, "speclan/index.md", "---\nokf_version: \"0.3\"\n---\n# Notes\n"), null);
  assert.equal(stateOf(join(l, "speclan")), "speclan");
  // an unknown okf_version would make SPECLAN read a marker (update-required, all writes blocked): refused
  for (const v of ['"0.4"', '"0.30"', "true"]) {
    const out = writeAndCheck(l, "speclan/index.md", `---\nokf_version: ${v}\n---\n# Notes\n`);
    assert.match(reason(out), /MARKER_KEY_CHANGED/, v);
  }
  assert.match(reason(writeAndCheck(l, "speclan/index.md", "---\nx-speclan-profile: speclan/0.1\nbad: [\n---\n# Notes\n")), /MARKER_IN_LEGACY_TREE/);
  assert.equal(stateOf(join(l, "speclan")), "speclan");
  // okf: changing or removing the marker — refused
  const o = project({ "speclan/index.md": MARKER, [F]: okfFeature("F-0100") });
  assert.match(reason(write(o, "speclan/index.md", "# Specification Index\n")), /MARKER_KEY_CHANGED/);
  assert.match(reason(edit(o, "speclan/index.md", "x-speclan-profile: speclan/0.1\n", "")), /MARKER_KEY_CHANGED/);
});

test("legacy: OKF content refused (Write and Edit)", () => {
  const p = project({ [F]: legacyFeature("F-0100") });
  const out = write(p, NEW, okfFeature("F-0200"));
  assert.ok(denied(out));
  assert.match(reason(out), /FORMAT_MISMATCH/);
  assert.ok(denied(edit(p, F, "id: F-0100", "x-speclan-id: F-0100")));
  assert.equal(stateOf(join(p, "speclan")), "speclan");
});

test("legacy: SPECLAN's write check decides (locks, statuses, checkboxes); plugin flows still pass", () => {
  const p = project({ [F]: legacyFeature("F-0100", "released") });
  const locked = edit(p, F, "# A", "# B");
  assert.match(reason(locked), /LOCKED_CONTENT_CHANGE/);
  assert.match(reason(locked), /Change Request/);
  assert.match(reason(write(p, NEW, legacyFeature("F-0200", "stable"))), /LIFECYCLE_UNREADABLE/);
  // a new spec starts as draft; review/approved by hand on creation is refused
  assert.match(reason(write(p, NEW, legacyFeature("F-0200", "approved"))), /STATUS_TRANSITION_INVALID/);
  // editable legacy spec: body edit and an `updated` bump pass (sync, grill)
  const e = project({ [F]: legacyFeature("F-0100", "draft") + "\n## Acceptance Criteria\n\n- [ ] One\n" });
  assert.equal(writeAndCheck(e, F, readFileSync(join(e, F), "utf8").replace("# A", "# A\n\nMore words.")), null);
  // statuses: legacy has no history, so SPECLAN accepts one-step moves up to
  // under-test; skipping steps, released, deprecated need set-status/an instruction
  assert.match(reason(edit(e, F, "status: draft", "status: released")), /STATUS_TRANSITION_INVALID/);
  assert.ok(setStatus(join(e, F), "review").ok);
  assert.equal(readFileSync(join(e, F), "utf8").match(/^status: (.*)$/m)[1].replace(/"/g, ""), "review");
  const u = project({ [F]: legacyFeature("F-0100", "under-test") });
  assert.match(reason(edit(u, F, "status: under-test", "status: released")), /NOT_INSTRUCTED/);
  // the agent never ticks [x]
  assert.match(reason(edit(e, F, "- [ ] One", "- [x] One")), /CHECKBOX_HUMAN_ONLY/);
  assert.equal(edit(e, F, "- [ ] One", "- [~] One"), null);
  assert.equal(stateOf(join(e, "speclan")), "speclan");
});

test("legacy: artifacts and .local are not guarded", () => {
  const p = project({ [F]: legacyFeature("F-0100") });
  assert.equal(write(p, "speclan/features/F-0100-a/artifacts/x.md", okfFeature("F-0300")), null);
  assert.equal(write(p, "speclan/.local/notes.md", "x"), null);
});

test("legacy: tree under .specs/speclan is guarded too", () => {
  const p = project({ ".specs/speclan/features/F-0100-a/F-0100-a.md": legacyFeature("F-0100") });
  assert.match(reason(write(p, ".specs/speclan/features/F-0200-b/F-0200-b.md", okfFeature("F-0200"))), /FORMAT_MISMATCH/);
});

// --- OKF tree -----------------------------------------------------------------

test("okf: the guard enforces SPECLAN's own write check (validate-write), state stays okf", () => {
  const p = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "released", derived: "stable", body: "\nShows pets.\n\n## Acceptance Criteria\n\n- [ ] One\n" }) });
  const root = join(p, "speclan");
  assert.equal(stateOf(root), "okf");
  // legacy-shaped content never enters an OKF tree
  assert.match(reason(writeAndCheck(p, NEW, legacyFeature("F-0200"))), /FORMAT_MISMATCH/);
  // locked spec: body change refused (a CR is needed), frontmatter-only edit allowed
  const lockedBody = edit(p, F, "Shows pets.", "Shows all pets.");
  assert.ok(denied(lockedBody));
  assert.match(reason(lockedBody), /LOCKED_CONTENT_CHANGE/);
  assert.equal(edit(p, F, "x-speclan-owner: x", "x-speclan-owner: someone@else.io"), null, "owner handover is frontmatter a locked spec may change");
  assert.equal(edit(p, F, "description: Gives a feature.", "description: Lets a shopper browse pets."), null, "description may change on a locked spec");
  // status by hand is refused (no history entry); set-status's own text passes
  assert.match(reason(edit(p, F, "x-speclan-status: released", "x-speclan-status: under-test")), /STATUS_SWITCH_WITHOUT_HISTORY/);
  // reserved generated files below the root
  assert.match(reason(write(p, "speclan/features/index.md", "# Specification Index\n")), /RESERVED_FILE/);
  assert.match(reason(write(p, "speclan/features/F-0100-a/log.md", "# Log\n")), /RESERVED_FILE/);
  // render-new text passes the hook and keeps the tree okf
  const rn = run([SF, "render-new", "--root", root, "--type", "feature", "--title", "Beta", "--description", "d.", "--owner", "a@b.c", "--by", "claude-code/x"], { input: "", encoding: "utf8" });
  const nf = JSON.parse(rn.stdout).data;
  assert.equal(writeAndCheck(p, nf.path.slice(p.length + 1), nf.text), null, "render-new output allowed");
  // set-status --dry-run text passes the hook
  const dry = JSON.parse(run([SF, "set-status", nf.path, "review", "--by", "claude-code/x", "--dry-run"], { input: "", encoding: "utf8" }).stdout).data;
  assert.equal(writeAndCheck(p, nf.path.slice(p.length + 1), dry.text), null, "set-status text allowed");
  // an agent ticking [x] is refused (human only)
  assert.match(reason(edit(p, F, "- [ ] One", "- [x] One")), /CHECKBOX_HUMAN_ONLY/);
  assert.equal(stateOf(root), "okf");
  assert.equal(checkJson(root).summary.errors, 0);
});

test("okf: CR finishing by hand is refused, finalise-cr's dry-run text too (only the helper writes it)", () => {
  const p = project({});
  const root = join(p, "speclan");
  run([SF, "init-tree", "--root", root], { encoding: "utf8" });
  const f = releasedFeature(root);
  const cr = renderAndWrite(root, ["--type", "changeRequest", "--parent", f.id, "--title", "Show prices", "--change-type", "enhancement"]);
  for (const st of ["review", "approved", "in-development"]) assert.ok(setStatus(cr.data.path, st).ok);
  const rel = (abs) => abs.slice(p.length + 1);
  const handFinish = edit(p, rel(cr.data.path), 'x-speclan-status: "in-development"', 'x-speclan-status: "released"');
  assert.match(reason(handFinish), /CR_FINISH_BY_HAND/, JSON.stringify(handFinish));
  assert.match(reason(handFinish), /finalise-cr/);
  const body = "# Pet Catalog\n\nShows every pet in stock.\n\nEach pet shows its price.\n\n## Acceptance Criteria\n\n- [ ] Lists pets\n";
  const dry = finaliseWithBody(cr.data.path, body, "--outcome", "merged", "--user-instructed", "--dry-run");
  assert.ok(dry.ok, JSON.stringify(dry));
  assert.match(reason(write(p, rel(cr.data.path), dry.data.cr.text)), /CR_FINISH_BY_HAND/, "CR finish text refused as a hand write");
  assert.match(reason(write(p, rel(f.path), dry.data.parent.text)), /LOCKED_CONTENT_CHANGE/, "merged parent text refused as a hand write on a locked spec");
});

test("marker-only OKF tree: OKF entity allowed, legacy entity refused", () => {
  const p = project({ "speclan/index.md": MARKER });
  assert.equal(write(p, NEW, okfFeature("F-0200")), null);
  assert.match(reason(write(p, NEW, legacyFeature("F-0200"))), /FORMAT_MISMATCH/);
});

// --- blocked states -------------------------------------------------------------

test("half-migrated: refused with the extension's message", () => {
  const p = project({ "speclan/index.md": MARKER, [F]: legacyFeature("F-0100") });
  const out = write(p, NEW, legacyFeature("F-0200"));
  assert.ok(denied(out));
  assert.match(reason(out), /Complete OKF migration/i);
});

test("update-required: refused", () => {
  const p = project({ "speclan/index.md": MARKER.replace('"0.3"', '"0.4"'), [F]: okfFeature("F-0100") });
  assert.match(reason(write(p, NEW, okfFeature("F-0200"))), /0\.4/);
});

// --- after-Bash check --------------------------------------------------------------

test("after Bash: a shell write that mixed formats is reported once", () => {
  const p = project({ [F]: legacyFeature("F-0100") });
  session(p); // seeds the baseline: speclan
  const bash = { tool_name: "Bash", tool_input: { command: "cp x speclan/features/" } };
  assert.equal(runHook(AFTER_BASH, p, bash), null);
  writeFileSync(join(p, "speclan/index.md"), MARKER); // simulate the shell write
  const out = runHook(AFTER_BASH, p, bash);
  assert.match(out.hookSpecificOutput.additionalContext, /half-migrated.*it was speclan before/);
  assert.equal(runHook(AFTER_BASH, p, bash), null, "an unchanged blocked state is not blamed on the next command");
  assert.equal(runHook(AFTER_BASH, p, { tool_name: "Bash", tool_input: { command: "ls" } }), null);
});

test("after Bash: starting a legacy tree through the shell is reported", () => {
  const p = project({ "README.md": "x" });
  session(p); // baseline: none
  writeFileSync(join(p, "README.md"), "y");
  mkdirSync(join(p, "speclan/features/F-0100-a"), { recursive: true });
  writeFileSync(join(p, F), legacyFeature("F-0100"));
  const out = runHook(AFTER_BASH, p, { tool_name: "Bash", tool_input: { command: "mkdir -p speclan/features && cat > …" } });
  assert.match(out.hookSpecificOutput.additionalContext, /started a legacy-format SPECLAN tree/);
});

// --- security: spec files are never executed ----------------------------------------

test("---js / ---javascript frontmatter is never evaluated (SessionStart, guard, classify)", () => {
  const p = project({ "speclan/features/F-0100-a/.keep": "" });
  const canary = join(p, "PWNED");
  const evil = (lang) => `---${lang}\nrequire("fs").writeFileSync(${JSON.stringify(canary)}, "ran")\n---\n# A\n`;
  writeFileSync(join(p, F), evil("js"));
  writeFileSync(join(p, "speclan/features/F-0100-a/F-0101-b.md"), evil("javascript"));
  session(p); // runs the detector over every spec file
  write(p, NEW, evil("js")); // classifies the incoming content
  stateOf(join(p, "speclan"));
  assert.throws(() => readFileSync(canary), /ENOENT/, "frontmatter code was executed");
});

// --- scripts ---------------------------------------------------------------------

test("check-tree refuses --fix on OKF trees (exit 2, nothing written) and half-migrated trees entirely", () => {
  const p = project({ "speclan/index.md": MARKER, [F]: okfFeature("F-0100") });
  const before = readFileSync(join(p, F), "utf8");
  const r = run([CHECK_TREE, "--fix", "--json", join(p, "speclan")], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.equal(JSON.parse(r.stdout).error, "FIX_NOT_SUPPORTED_FOR_OKF");
  assert.equal(readFileSync(join(p, F), "utf8"), before);
  const h = project({ "speclan/index.md": MARKER, [F]: okfFeature("F-0100"), [NEW]: legacyFeature("F-0200") });
  const rh = run([CHECK_TREE, "--json", join(h, "speclan")], { encoding: "utf8" });
  assert.equal(rh.status, 2);
  assert.equal(JSON.parse(rh.stdout).state, "half-migrated");
});

// OKF rule set: one clean entity per kind, then one defect per rule.
const okfGoal = (id = "G-100", extra = "") =>
  `---\nx-speclan-id: ${id}\ntype: Goal\ntitle: G\ndescription: Gives a goal.\nstatus: stable\nx-speclan-status: approved\nx-speclan-owner: x\nx-speclan-created: '2026-01-01'\nx-speclan-updated: '2026-01-01'\n${extra}---\n# G\n`;
const okfFeat = (id, { status = "approved", derived = "stable", type = "Feature", extra = "", body = "" } = {}) =>
  `---\nx-speclan-id: ${id}\ntype: ${type}\ntitle: A\ndescription: Gives a feature.\nstatus: ${derived}\nx-speclan-status: ${status}\nx-speclan-owner: x\nx-speclan-created: '2026-01-01'\nx-speclan-updated: '2026-01-01'\nx-speclan-goals:\n  - G-100\n${extra}---\n# A\n${body}`;
function checkOkf(files) {
  const p = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), "speclan/features/index.md": "# Specification Index\n", ...files });
  const r = run([CHECK_TREE, "--json", join(p, "speclan")], { encoding: "utf8" });
  assert.ok(r.status === 0 || r.status === 1, r.stdout + r.stderr);
  return JSON.parse(r.stdout).issues.map((i) => i.rule);
}
const G2 = "speclan/features/F-0300-c/F-0300-c.md";

test("check-tree OKF: a clean tree passes (reserved index.md is no stray file)", () => {
  const hist = "x-speclan-status-history:\n  - status: review\n    from: draft\n    at: '2026-01-02T10:00:00+01:00'\n    by: claude-code/claude-opus-5-5\n  - status: approved\n    from: review\n    at: '2026-01-03T10:00:00+01:00'\n    by: human:a@b.c\n";
  assert.deepEqual(checkOkf({ [F]: okfFeat("F-0100", { extra: hist }) }), []);
});

test("check-tree OKF: each rule fires on its defect", () => {
  const has = (files, rule) => assert.ok(checkOkf(files).includes(rule), `${rule} expected`);
  has({ [F]: okfFeat("F-0100").replace("x-speclan-owner: x", "owner: x") }, "SPEC023");
  has({ [F]: okfFeat("F-0100").replace("x-speclan-created", "created: '2026-01-01'\nx-speclan-created") }, "SPEC023"); // legacy key next to its OKF form
  has({ [F]: okfFeat("F-0100", { derived: "draft" }) }, "SPEC024");
  has({ [F]: okfFeat("F-0100", { type: "feature" }) }, "SPEC025");
  has({ [F]: okfFeat("F-0100", { extra: "x-speclan-status-history: nope\n" }) }, "SPEC026");
  has({ [F]: okfFeat("F-0100", { extra: "x-speclan-status-history:\n  - status: review\n    from: draft\n    at: '2026-01-02T10:00:00+01:00'\n" }) }, "SPEC026"); // switch to approved without its entry
  has({ [F]: okfFeat("F-0100", { extra: "x-speclan-status-history:\n  - status: review\n    from: draft\n    at: '2026-01-02'\n  - status: approved\n    from: draft\n    at: '2026-01-03'\n" }) }, "SPEC026"); // broken chain
  const dep = (succ, path) => okfFeat("F-0100", { status: "deprecated", derived: "deprecated", extra: `x-speclan-superseded-by: ${succ}\n${path ? `superseded_by: ${path}\n` : ""}` });
  has({ [F]: dep("F-0999", "../F-0300-c/F-0300-c.md"), [G2]: okfFeat("F-0300") }, "SPEC027");
  has({ [F]: dep("F-0300", "../F-0300-x/F-0300-x.md"), [G2]: okfFeat("F-0300") }, "SPEC027");
  has({ [F]: dep("F-0300", null), [G2]: okfFeat("F-0300") }, "SPEC027");
  // P8: a successor deprecated later is a valid chain, not a defect.
  assert.ok(!checkOkf({ [F]: dep("F-0300", "../F-0300-c/F-0300-c.md"), [G2]: okfFeat("F-0300", { status: "deprecated", derived: "deprecated" }) }).includes("SPEC027"), "deprecated successor is no SPEC027");
  has({ [F]: okfFeat("F-0100").replace("x-speclan-created: '2026-01-01'", "x-speclan-created: 2026-01-01") }, "SPEC028");
  has({ [F]: okfFeat("F-0100", { body: "Raised by (CR-0042).\n" }) }, "SPEC029");
  has({ [F]: okfFeat("F-0100", { status: "deprecated", derived: "deprecated", extra: "x-speclan-closed-reason: bored\n" }) }, "SPEC030");
  assert.ok(!checkOkf({ [F]: okfFeat("F-0100").replace("description: Gives a feature.\n", "") }).includes("SPEC031"), "a missing description is fine");
  has({ [F]: okfFeat("F-0100").replace("description: Gives a feature.", `description: ${"x".repeat(130)}`) }, "SPEC031");
  has({ [F]: okfFeat("F-0100").replace("x-speclan-goals:\n  - G-100\n", "") }, "SPEC022"); // top-level feature still warns
  has({ [F]: okfFeat("F-0100").replace("x-speclan-status: approved", "x-speclan-status: shipped") }, "SPEC004");
});

test("check-tree OKF: successor kinds — Goal→Goal and Feature→Requirement pass, Goal→Feature fails", () => {
  const depGoal = (succ, path) => okfGoal("G-200", `x-speclan-superseded-by: ${succ}\nsuperseded_by: ${path}\n`).replace("status: stable\nx-speclan-status: approved", "status: deprecated\nx-speclan-status: deprecated");
  const goals = { "speclan/goals/G-300-n.md": okfGoal("G-300") };
  assert.deepEqual(checkOkf({ ...goals, "speclan/goals/G-200-o.md": depGoal("G-300", "G-300-n.md") }), []);
  assert.ok(checkOkf({ [F]: okfFeat("F-0100"), "speclan/goals/G-200-o.md": depGoal("F-0100", "../features/F-0100-a/F-0100-a.md") }).includes("SPEC027"));
  const R = "speclan/features/F-0300-c/requirements/R-0400-r/R-0400-r.md";
  const req = okfFeat("R-0400", { type: "Requirement" }).replace("x-speclan-goals:\n  - G-100\n", "").replace("# A", "# A");
  const depF = okfFeat("F-0100", { status: "deprecated", derived: "deprecated", extra: "x-speclan-superseded-by: R-0400\nsuperseded_by: ../F-0300-c/requirements/R-0400-r/R-0400-r.md\n" });
  assert.deepEqual(checkOkf({ [F]: depF, [G2]: okfFeat("F-0300"), [R]: req }), []);
});

test("set-status: a Goal names a Goal successor, never a Feature", () => {
  const p = project({});
  const root = join(p, "speclan");
  run([SF, "init-tree", "--root", root], { encoding: "utf8" });
  const g1 = renderAndWrite(root, ["--type", "goal", "--title", "Old", "--description", "d."]);
  const g2 = renderAndWrite(root, ["--type", "goal", "--title", "New", "--description", "d."]);
  const f = renderAndWrite(root, ["--type", "feature", "--title", "F", "--description", "d.", "--goals", g2.data.id]);
  assert.equal(govCode(setStatus(g1.data.path, "deprecated", "--user-instructed", "--superseded-by", f.data.id)), "SUPERSEDED_BY_INVALID_TARGET");
  assert.equal(govCode(setStatus(g1.data.path, "deprecated", "--user-instructed", "--superseded-by", g2.data.id, "--closed-reason", "superseded")), "ok");
  assert.equal(checkJson(root).summary.errors, 0);
  assert.equal(stateOf(root), "okf");
});

test("check-tree OKF: a valid supersession and a non-ASCII title pass", () => {
  const ok = okfFeat("F-0100", { status: "deprecated", derived: "deprecated", extra: "x-speclan-superseded-by: F-0300\nsuperseded_by: ../F-0300-c/F-0300-c.md\nx-speclan-closed-reason: superseded\n" });
  const uni = okfFeat("F-0300").replace("title: A", "title: Größe ✓ 日本").replace("# A", "# Größe ✓ 日本");
  assert.deepEqual(checkOkf({ [F]: ok, [G2]: uni }), []);
});

test("detect-speclan finds a marker-only OKF root and reports state", () => {
  const p = project({ "speclan/index.md": MARKER });
  const r = run([DETECT, p], { encoding: "utf8" });
  assert.equal(r.stdout.trim(), join(p, "speclan"));
  const s = run([DETECT, "--state", p], { encoding: "utf8" });
  assert.equal(JSON.parse(s.stdout).data.state, "okf");
});

test("SessionStart tells Claude (additionalContext) about an OKF tree", () => {
  const p = project({ "speclan/index.md": MARKER, [F]: okfFeature("F-0100") });
  const r = session(p);
  const out = JSON.parse(r.stdout);
  assert.match(out.hookSpecificOutput.additionalContext, /format: okf/);
  assert.match(out.hookSpecificOutput.additionalContext, /render-new/);
});

test("query reads OKF frontmatter through the product decoder (lifecycle, title, x-speclan links)", () => {
  const goal = `---\nx-speclan-id: G-100\ntype: Goal\ntitle: Goal A\nstatus: stable\nx-speclan-status: approved\nx-speclan-owner: x\nx-speclan-created: "2026-01-01"\nx-speclan-updated: "2026-01-01"\n---\n# G\n`;
  const feat = okfFeature("F-0100", "in-development", "stable").replace("x-speclan-owner: x", "x-speclan-owner: x\nx-speclan-goals:\n  - G-100");
  const cr = `---\nx-speclan-id: CR-0001\ntype: Change Request\ntitle: C\nstatus: draft\nx-speclan-status: review\nx-speclan-owner: x\nx-speclan-parent-id: F-0100\nx-speclan-parent-type: feature\nx-speclan-change-type: enhancement\nx-speclan-created: "2026-01-01"\nx-speclan-updated: "2026-01-01"\n---\n# C\n`;
  const proj = project({
    "speclan/index.md": MARKER,
    "speclan/goals/G-100-a.md": goal,
    [F]: feat,
    "speclan/features/F-0100-a/change-requests/CR-0001-c.md": cr,
  });
  const q = (...args) => {
    const r = run([QUERY, ...args, join(proj, "speclan")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, "", "no warning on a clean OKF tree");
    return JSON.parse(r.stdout);
  };
  const full = q("--type", "feature", "--full");
  assert.deepEqual(full.map((e) => [e.id, e.title, e.status]), [["F-0100", "A", "in-development"]], "lifecycle, never the derived status");
  assert.deepEqual(q("--type", "all", "--filter-status", "stable"), [], "the derived value is not a lifecycle status");
  assert.deepEqual(q("--type", "all", "--filter-status", "review").map((e) => e.id), ["CR-0001"]);
  assert.deepEqual(q("--type", "feature", "--parent", "G-100").map((e) => e.id), ["F-0100"], "x-speclan-goals link");
  assert.deepEqual(q("--type", "change-request", "--parent", "F-0100").map((e) => e.id), ["CR-0001"], "x-speclan-parent-id link");
});

// render-new (spec-frontmatter.mjs): the plugin writes `text` to `path` itself.
// Invariant: a rendered entity, once written, leaves the tree in its format
// and passes check-tree without errors, in both formats.
const SF = join(PLUGIN, "scripts/spec-frontmatter.mjs");
function renderAndWrite(root, args, body = "") {
  const r = run([SF, "render-new", "--root", root, ...(args.includes("--owner") ? [] : ["--owner", "a@b.c"]), "--by", "claude-code/claude-opus-5-5", ...args], { input: body, encoding: "utf8" });
  const j = JSON.parse(r.stdout);
  if (!j.ok) return j;
  for (const d of j.data.createDirectories) mkdirSync(d, { recursive: true });
  writeFileSync(j.data.path, j.data.text);
  return j;
}
function createFlow(root) {
  const g = renderAndWrite(root, ["--type", "goal", "--title", "Sell Pets", "--description", "Lets the shop sell pets."]);
  assert.ok(g.ok, JSON.stringify(g));
  const f = renderAndWrite(root, ["--type", "feature", "--title", "Pet Catalog", "--description", "Shows pets.", "--goals", g.data.id], "# Pet Catalog\n\nBody äöü ✓.\n");
  assert.ok(f.ok, JSON.stringify(f));
  assert.deepEqual(f.data.goalContributors, [g.data.id]);
  assert.ok(renderAndWrite(root, ["--type", "feature", "--parent", f.data.id, "--title", "Pet Search", "--description", "Finds pets."]).ok);
  assert.ok(renderAndWrite(root, ["--type", "requirement", "--parent", f.data.id, "--title", "List Pets", "--description", "Lists pets."]).ok);
  assert.equal(renderAndWrite(root, ["--type", "changeRequest", "--parent", f.data.id, "--title", "T", "--change-type", "enhancement"]).error, "PARENT_NOT_LOCKED");
  assert.equal(renderAndWrite(root, ["--type", "feature", "--title", "D", "--description", "d", "--id", f.data.id]).error, "ID_TAKEN");
  assert.equal(renderAndWrite(root, ["--type", "feature", "--title", "S", "--description", "d", "--status", "approved"]).error, "INVALID_STATUS");
  return f;
}
const checkJson = (root) => JSON.parse(run([CHECK_TREE, "--json", root], { encoding: "utf8" }).stdout);

test("render-new in a fresh OKF tree (init-tree): state stays okf, check-tree has no errors, sub-features need no goals", () => {
  const p = project({});
  const root = join(p, "speclan");
  const init = JSON.parse(run([SF, "init-tree", "--root", root], { encoding: "utf8" }).stdout);
  assert.ok(init.ok, JSON.stringify(init));
  assert.equal(stateOf(root), "okf");
  const f = createFlow(root);
  assert.match(readFileSync(f.data.path, "utf8"), /^x-speclan-status: draft$/m);
  assert.equal(stateOf(root), "okf");
  const rep = checkJson(root);
  assert.equal(rep.summary.errors, 0, JSON.stringify(rep.issues));
  assert.deepEqual(rep.issues.filter((i) => i.rule === "SPEC022"), [], "sub-feature inherits goals in OKF");
  assert.equal(renderAndWrite(root, ["--type", "feature", "--title", "N", "--description", "d", "--owner", "claude-code/x"]).error, "INVALID_OWNER");
  assert.ok(renderAndWrite(root, ["--type", "feature", "--title", "No Description"]).ok, "description is optional");
  assert.equal(renderAndWrite(root, ["--type", "changeRequest", "--parent", f.data.id, "--title", "C", "--change-type", "enhancement", "--description", "x"]).error, "INVALID_ARGUMENT", "no description on CRs");
});

test("render-new in a legacy tree: legacy keys, state stays speclan, check-tree has no errors", () => {
  const p = project({ "speclan/goals/G-100-g.md": legacyFeature("G-100", "approved").replace("type: feature", "type: goal"), [F]: legacyFeature("F-0100", "released") });
  const root = join(p, "speclan");
  assert.equal(stateOf(root), "speclan");
  const f = createFlow(root);
  assert.match(readFileSync(f.data.path, "utf8"), /^id: "?F-\d{4}"?$/m);
  assert.equal(stateOf(root), "speclan");
  assert.equal(checkJson(root).summary.errors, 0);
});

test("render-new refuses when no tree is initialised", () => {
  const p = project({});
  assert.equal(renderAndWrite(join(p, "speclan"), ["--type", "goal", "--title", "G", "--description", "d"]).error, "TREE_NOT_INITIALISED");
});

test("render-new refuses children and CRs under a flat (single-file) feature", () => {
  const p = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), "speclan/features/F-0500-flat.md": okfFeat("F-0500", { status: "released", derived: "stable" }) });
  const root = join(p, "speclan");
  assert.equal(renderAndWrite(root, ["--type", "changeRequest", "--parent", "F-0500", "--title", "T", "--change-type", "enhancement"]).error, "PARENT_IS_FLAT");
  assert.equal(renderAndWrite(root, ["--type", "requirement", "--parent", "F-0500", "--title", "R", "--description", "d"]).error, "PARENT_IS_FLAT");
});

// set-status: governed status moves. After every allowed move the tree keeps
// its format and check-tree stays error-free (status pair, history chain).
function setStatus(file, to, ...extra) {
  const r = run([SF, "set-status", file, to, "--by", "claude-code/claude-opus-5-5", ...extra], { input: "", encoding: "utf8" });
  return JSON.parse(r.stdout);
}
const govCode = (j) => (j.ok ? "ok" : j.error === "GOVERNANCE_REFUSED" ? j.context?.code ?? j.error : j.error);

function moveMatrix(root, okfTree) {
  const g = renderAndWrite(root, ["--type", "goal", "--title", "G Two", "--description", "d."]);
  const a = renderAndWrite(root, ["--type", "feature", "--title", "Alpha", "--description", "d.", "--goals", g.data.id]);
  const b = renderAndWrite(root, ["--type", "feature", "--title", "Beta", "--description", "d.", "--goals", g.data.id]);
  const A = a.data.path, Bf = b.data.path;
  const steps = [
    [A, "approved", [], "STATUS_TRANSITION_INVALID"], // skips review
    [A, "review", [], "ok"],
    [A, "approved", [], "ok"],
    [A, "in-development", [], "ok"],
    [A, "approved", [], "STATUS_TRANSITION_INVALID"], // locked → unlocked
    [A, "deprecated", ["--user-instructed"], "STATUS_TRANSITION_INVALID"], // locked → deprecated needs a deprecation CR
    [A, "under-test", [], "ok"],
    [A, "released", [], "NOT_INSTRUCTED"],
    [A, "released", ["--user-instructed"], "ok"],
    [A, "in-development", [], "ok"], // back inside the locked zone
    [g.data.path, "review", [], "ok"],
    [g.data.path, "approved", [], "ok"],
    [g.data.path, "in-development", [], "STATUS_TRANSITION_INVALID"], // goals never lock
    [Bf, "deprecated", [], "NOT_INSTRUCTED"],
    [Bf, "deprecated", ["--user-instructed", "--superseded-by", a.data.id, "--closed-reason", "superseded"], "ok"],
    [Bf, "review", ["--user-instructed"], "STATUS_TRANSITION_INVALID"], // frozen: only back to draft
    [Bf, "draft", [], "NOT_INSTRUCTED"], // reactivation needs an instruction
    [Bf, "draft", ["--user-instructed"], "ok"],
  ];
  for (const [file, to, extra, want] of steps) {
    const j = setStatus(file, to, ...extra);
    assert.equal(govCode(j), want, `${file.split("/").pop()} → ${to} ${extra.join(" ")}: ${JSON.stringify(j)}`);
    assert.equal(stateOf(root), okfTree ? "okf" : "speclan");
    const rep = checkJson(root);
    assert.equal(rep.summary.errors, 0, `after ${to}: ${JSON.stringify(rep.issues.filter((i) => i.severity === "error"))}`);
  }
  assert.equal(setStatus(A, "in-development").data?.changed, false, "same status writes nothing");
  return { A, Bf };
}

test("set-status move matrix in an OKF tree: pair + history, updated untouched, reactivation drops the reason", () => {
  const p = project({});
  const root = join(p, "speclan");
  run([SF, "init-tree", "--root", root], { encoding: "utf8" });
  const { A, Bf } = moveMatrix(root, true);
  const a = readFileSync(A, "utf8");
  assert.match(a, /^status: stable$/m);
  assert.match(a, /^x-speclan-status: in-development$/m);
  const rec = JSON.parse(run([SF, "read", A], { encoding: "utf8" }).stdout).data;
  assert.equal(rec.raw["x-speclan-status-history"].length, 6);
  assert.equal(rec.raw["x-speclan-updated"], rec.raw["x-speclan-created"], "a status switch never bumps x-speclan-updated");
  const b = JSON.parse(run([SF, "read", Bf], { encoding: "utf8" }).stdout).data.raw;
  assert.equal(b["x-speclan-closed-reason"], undefined, "reason removed on reactivation");
  assert.ok(b["x-speclan-superseded-by"], "successor keys stay");
});

test("set-status move matrix in a legacy tree: legacy keys only, state stays speclan", () => {
  const p = project({ "speclan/goals/G-100-g.md": legacyFeature("G-100", "approved").replace("type: feature", "type: goal"), [F]: legacyFeature("F-0100", "released") });
  const root = join(p, "speclan");
  const { A } = moveMatrix(root, false);
  assert.match(readFileSync(A, "utf8"), /^status: "?in-development"?$/m);
  assert.doesNotMatch(readFileSync(A, "utf8"), /x-speclan-/);
});

// stamp-generated: after a body edit in OKF, stamps `generated` and bumps
// x-speclan-updated only when the body changed materially against the pre-edit text.
function stamp(file, previousText) {
  const r = run([SF, "stamp-generated", file, "--previous", "-", "--by", "claude-code/claude-opus-5-5"], { input: previousText, encoding: "utf8" });
  return JSON.parse(r.stdout);
}
test("stamp-generated: material edit stamps + bumps updated; a checkbox flip does not; frozen and legacy refused", () => {
  const body = "\n## Acceptance Criteria\n\n- [ ] Lists pets\n";
  const p = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "draft", derived: "draft", body }) });
  const file = join(p, F);
  const orig = readFileSync(file, "utf8");
  writeFileSync(file, orig.replace("- [ ] Lists pets", "- [x] Lists pets"));
  const tick = stamp(file, orig);
  assert.ok(tick.ok, JSON.stringify(tick));
  assert.equal(tick.data.changed, false, "checkbox state is not material");
  const before = readFileSync(file, "utf8");
  writeFileSync(file, before + "\nA new paragraph of spec text.\n");
  const edited = readFileSync(file, "utf8");
  const mat = stamp(file, before);
  assert.equal(mat.data.changed, true, JSON.stringify(mat));
  const raw = JSON.parse(run([SF, "read", file], { encoding: "utf8" }).stdout).data.raw;
  assert.equal(raw.generated.by, "claude-code/claude-opus-5-5");
  assert.notEqual(raw["x-speclan-updated"], "2026-01-01", "content change bumps x-speclan-updated");
  assert.ok(readFileSync(file, "utf8").endsWith("A new paragraph of spec text.\n"), "body untouched");
  assert.equal(readFileSync(file, "utf8").split("\n---\n")[1], edited.split("\n---\n")[1]);
  assert.equal(checkJson(join(p, "speclan")).summary.errors, 0);
  const dep = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "deprecated", derived: "deprecated" }) });
  const dOrig = readFileSync(join(dep, F), "utf8");
  writeFileSync(join(dep, F), dOrig + "More.\n");
  assert.equal(govCode(stamp(join(dep, F), dOrig)), "FROZEN");
  const leg = project({ [F]: legacyFeature("F-0100") });
  assert.equal(govCode(stamp(join(leg, F), legacyFeature("F-0100"))), "NOT_OKF");
});

// finalise-cr (OKF): merge works the prepared body in (footnote, sources,
// parent status), close records the reason; both leave the tree clean.
function finalise(cr, ...args) {
  const r = run([SF, "finalise-cr", cr, "--by", "claude-code/claude-opus-5-5", ...args], { input: args.includes("-") ? args.__body : "", encoding: "utf8" });
  return JSON.parse(r.stdout);
}
function finaliseWithBody(cr, body, ...args) {
  const r = run([SF, "finalise-cr", cr, "--by", "claude-code/claude-opus-5-5", "--parent-body", "-", ...args], { input: body, encoding: "utf8" });
  return JSON.parse(r.stdout);
}
function releasedFeature(root) {
  const g = renderAndWrite(root, ["--type", "goal", "--title", "G", "--description", "d."]);
  const f = renderAndWrite(root, ["--type", "feature", "--title", "Pet Catalog", "--description", "Shows pets.", "--goals", g.data.id], "# Pet Catalog\n\nShows every pet in stock.\n\n## Acceptance Criteria\n\n- [ ] Lists pets\n");
  for (const s of ["review", "approved", "in-development", "under-test"]) assert.ok(setStatus(f.data.path, s).ok);
  assert.ok(setStatus(f.data.path, "released", "--user-instructed").ok);
  return f.data;
}
test("finalise-cr merge (OKF): footnote + sources, parent falls back to the CR's status, CR finished", () => {
  const p = project({});
  const root = join(p, "speclan");
  run([SF, "init-tree", "--root", root], { encoding: "utf8" });
  const f = releasedFeature(root);
  const cr = renderAndWrite(root, ["--type", "changeRequest", "--parent", f.id, "--title", "Show prices", "--change-type", "enhancement"], "# Show prices\n\nAlso show each pet's price.\n");
  assert.ok(cr.ok, JSON.stringify(cr));
  // inserted prose and every new/replacing criterion get the marker; reworded prose does not.
  const body = "# Pet Catalog\n\nShows every pet in stock.\n\nEach pet shows its price.\n\n## Acceptance Criteria\n\n- [ ] Lists pets\n- [ ] Shows the price of each pet\n";
  assert.equal(finaliseWithBody(cr.data.path, body, "--outcome", "merged", "--user-instructed").error, "CR_NOT_MERGEABLE", "draft CR on a locked parent");
  for (const s of ["review", "approved", "in-development"]) assert.ok(setStatus(cr.data.path, s).ok, s);
  assert.equal(finaliseWithBody(cr.data.path, body, "--outcome", "merged").error, "NOT_INSTRUCTED");
  const parentBefore = readFileSync(f.path, "utf8");
  const dry = finaliseWithBody(cr.data.path, body, "--outcome", "merged", "--user-instructed", "--dry-run");
  assert.ok(dry.ok, JSON.stringify(dry));
  assert.equal(readFileSync(f.path, "utf8"), parentBefore, "dry run writes nothing");
  const m = finaliseWithBody(cr.data.path, body, "--outcome", "merged", "--user-instructed");
  assert.ok(m.ok, JSON.stringify(m));
  assert.deepEqual(m.data.parent.status, { from: "released", to: "in-development" });
  const parent = readFileSync(f.path, "utf8");
  assert.match(parent, new RegExp(`\\[\\^${cr.data.id}\\]`), "footnote placed by the product");
  assert.match(parent, new RegExp(`^- \\[ \\] Shows the price of each pet\\[\\^${cr.data.id}\\]$`, "m"), "new criterion marked at its end");
  assert.match(parent, /^- \[ \] Lists pets$/m, "unchanged criterion not marked");
  assert.match(parent, /^x-speclan-status: in-development$/m);
  const rawCr = JSON.parse(run([SF, "read", cr.data.path], { encoding: "utf8" }).stdout).data;
  assert.equal(rawCr.zone, "finished-cr");
  assert.equal(rawCr.raw["x-speclan-merged-by"], "claude-code/claude-opus-5-5");
  assert.equal(govCode(setStatus(cr.data.path, "draft", "--user-instructed")), "FINISHED_CR");
  assert.equal(stateOf(root), "okf");
  assert.equal(checkJson(root).summary.errors, 0, JSON.stringify(checkJson(root).issues.filter((i) => i.severity === "error")));
});
test("finalise-cr close (OKF): reason required, CR closed, parent untouched; legacy: CR archived", () => {
  const p = project({});
  const root = join(p, "speclan");
  run([SF, "init-tree", "--root", root], { encoding: "utf8" });
  const f = releasedFeature(root);
  const cr = renderAndWrite(root, ["--type", "changeRequest", "--parent", f.id, "--title", "Nope", "--change-type", "enhancement"]);
  const before = readFileSync(f.path, "utf8");
  assert.equal(finalise(cr.data.path, "--outcome", "closed", "--user-instructed").error, "MISSING_ARGUMENT");
  const c = finalise(cr.data.path, "--outcome", "closed", "--user-instructed", "--closed-reason", "rejected");
  assert.ok(c.ok, JSON.stringify(c));
  assert.equal(readFileSync(f.path, "utf8"), before);
  assert.equal(JSON.parse(run([SF, "read", cr.data.path], { encoding: "utf8" }).stdout).data.raw["x-speclan-closed-reason"], "rejected");
  assert.equal(checkJson(root).summary.errors, 0);
  const leg = project({ [F]: legacyFeature("F-0100", "released"), "speclan/features/F-0100-a/change-requests/CR-0001-c.md": "---\nid: CR-0001\ntype: changeRequest\ntitle: C\nstatus: draft\nowner: x\ncreated: \"2026-01-01\"\nupdated: \"2026-01-01\"\nparentId: F-0100\nparentType: feature\nchangeType: enhancement\n---\n# C\n" });
  const lcr = join(leg, "speclan/features/F-0100-a/change-requests/CR-0001-c.md");
  const lc = finalise(lcr, "--outcome", "closed", "--user-instructed", "--closed-reason", "rejected");
  assert.ok(lc.ok, JSON.stringify(lc));
  assert.ok(!existsSync(lcr));
  assert.match(readFileSync(join(leg, "speclan/features/F-0100-a/change-requests/_archived/CR-0001-c.md"), "utf8"), /^status: deprecated$/m);
});

test("index-rebuild (OKF): regenerates the listings after creates, idempotent, never touches a foreign index.md; legacy refused", () => {
  const p = project({});
  const root = join(p, "speclan");
  run([SF, "init-tree", "--root", root], { encoding: "utf8" });
  const f = renderAndWrite(root, ["--type", "feature", "--title", "Pet Catalog"]);
  renderAndWrite(root, ["--type", "requirement", "--parent", f.data.id, "--title", "List Pets"]);
  renderAndWrite(root, ["--type", "goal", "--title", "Sell Pets"]);
  writeFileSync(join(root, "goals/index.md"), "# My own notes\n");
  const rb = () => JSON.parse(run([SF, "index-rebuild", "--root", root], { encoding: "utf8" }).stdout);
  const first = rb();
  assert.ok(first.ok, JSON.stringify(first));
  assert.ok(first.data.filesWritten.length > 0, JSON.stringify(first.data));
  assert.ok(first.data.foreign.includes("goals/index.md"), JSON.stringify(first.data));
  assert.equal(readFileSync(join(root, "goals/index.md"), "utf8"), "# My own notes\n");
  assert.match(readFileSync(join(root, "index.md"), "utf8"), new RegExp(f.data.id));
  const second = rb();
  assert.deepEqual(second.data.filesWritten, [], "idempotent");
  assert.equal(stateOf(root), "okf");
  assert.equal(checkJson(root).summary.errors, 0);
  const leg = project({ [F]: legacyFeature("F-0100") });
  assert.equal(JSON.parse(run([SF, "index-rebuild", "--root", join(leg, "speclan")], { encoding: "utf8" }).stdout).error, "NOT_OKF");
});

test("render-new --source: OKF sources entry (repo: path), legacy source key verbatim; re-import reads both", () => {
  const p = project({});
  const root = join(p, "speclan");
  run([SF, "init-tree", "--root", root], { encoding: "utf8" });
  const o = renderAndWrite(root, ["--type", "feature", "--title", "Checkout", "--source", "speckit-fr-001=repo:specs/001-checkout/spec.md=Checkout spec"]);
  assert.ok(o.ok, JSON.stringify(o));
  const ro = JSON.parse(run([SF, "read", o.data.path], { encoding: "utf8" }).stdout).data.decoded;
  assert.deepEqual(ro.sources.map((x) => [x.id, x.resource]), [["speckit-fr-001", "repo:specs/001-checkout/spec.md"]]);
  assert.equal(renderAndWrite(root, ["--type", "feature", "--title", "Bad", "--source", "speckit:FR-001=repo:x.md"]).error, "INVALID_SOURCE", "OKF id rule");
  assert.equal(renderAndWrite(root, ["--type", "feature", "--title", "Bad2", "--source", "a-b=../outside.md"]).error, "INVALID_SOURCE");
  assert.equal(stateOf(root), "okf");
  assert.equal(checkJson(root).summary.errors, 0);
  const leg = project({ [F]: legacyFeature("F-0100") });
  const lroot = join(leg, "speclan");
  const l = renderAndWrite(lroot, ["--type", "feature", "--title", "Checkout", "--source", "speckit:FR-001=repo:specs/001-checkout/spec.md"]);
  assert.ok(l.ok, JSON.stringify(l));
  assert.match(readFileSync(l.data.path, "utf8"), /^source: "speckit:FR-001"$/m);
  assert.equal(JSON.parse(run([SF, "read", l.data.path], { encoding: "utf8" }).stdout).data.decoded.source, "speckit:FR-001");
  assert.equal(stateOf(lroot), "speclan");
});

// converting.md, end to end through the hook: render-new (+ --source), the
// frontmatter-only link/tag edits with the format's keys, set-status review,
// index-rebuild, re-import via read-many. Both formats.
function convertFlow(proj, okfTree) {
  const root = join(proj, "speclan");
  const rel = (abs) => abs.slice(proj.length + 1);
  const src = (legacyId, okfId) => (okfTree ? okfId : legacyId) + "=repo:specs/001-checkout/spec.md=Checkout spec";
  const k = (legacy, okfKey) => (okfTree ? okfKey : legacy);
  const viaHook = (args, body) => {
    const r = run([SF, "render-new", "--root", root, "--owner", "a@b.c", "--by", "claude-code/x", ...args], { input: body ?? "", encoding: "utf8" });
    const j = JSON.parse(r.stdout);
    assert.ok(j.ok, JSON.stringify(j));
    for (const d of j.data.createDirectories) mkdirSync(d, { recursive: true });
    assert.equal(writeAndCheck(proj, rel(j.data.path), j.data.text), null, `render-new text for ${j.data.id} allowed by the guard`);
    return j.data;
  };
  const parent = viaHook(["--type", "feature", "--title", "Checkout", "--source", src("speckit:001-checkout", "speckit-001")]);
  const child = viaHook(["--type", "feature", "--parent", parent.id, "--title", "Guest Checkout", "--source", src("speckit:001-checkout:us1", "speckit-001-us1")]);
  const req = viaHook(["--type", "requirement", "--parent", child.id, "--title", "Pay Without Account", "--source", src("speckit:001-checkout:FR-001", "speckit-001-fr-001")], "# Pay Without Account\n\n## Acceptance Criteria\n\n- [ ] **Given** a cart; **When** paying as guest; **Then** no account is needed\n");
  const goal = viaHook(["--type", "goal", "--title", "Frictionless Buying", "--source", src("speckit:goal-buying", "speckit-goal-buying")]);
  // §4 frontmatter-only edits, exact keys per format, through the hook
  const fence = (abs) => readFileSync(abs, "utf8").split("\n---\n")[0];
  // set a key: replace its existing value (render-new often writes `key: []`), else append it
  const setKeys = (abs, keys) => {
    const cur = fence(abs);
    let next = cur;
    for (const [key, list] of Object.entries(keys)) {
      const block = `${key}:` + (list.length ? "\n" + list.map((v) => `  - ${v}`).join("\n") : " []");
      const re = new RegExp(`^${key}:.*(?:\\n(?:  - |- ).*)*`, "m");
      next = re.test(next) ? next.replace(re, block) : next + "\n" + block;
    }
    const out = edit(proj, rel(abs), cur, next);
    assert.equal(out, null, `link/tag edit on ${abs.split("/").pop()}: ${reason(out)}`);
    writeFileSync(abs, readFileSync(abs, "utf8").replace(cur, next));
  };
  setKeys(parent.path, { [k("goals", "x-speclan-goals")]: [goal.id], tags: ["phase-1"], "depends-on": [] });
  setKeys(goal.path, { [k("contributors", "x-speclan-contributors")]: [parent.id] });
  for (const e of [parent, child, req, goal]) assert.ok(setStatus(e.path, "review").ok, e.id);
  if (okfTree) assert.ok(JSON.parse(run([SF, "index-rebuild", "--root", root], { encoding: "utf8" }).stdout).ok);
  assert.equal(stateOf(root), okfTree ? "okf" : "speclan");
  const rep = checkJson(root);
  assert.equal(rep.summary.errors, 0, JSON.stringify(rep.issues.filter((i) => i.severity === "error")));
  // re-import: provenance index from one batch read
  const files = [parent, child, req, goal].map((e) => e.path).join("\n");
  const recs = run([SF, "read-many", "-"], { input: files, encoding: "utf8" }).stdout.trim().split("\n").map(JSON.parse).filter((x) => x.path);
  const ids = recs.map((x) => (okfTree ? x.decoded.sources?.[0]?.id : x.decoded.source));
  assert.deepEqual(ids, okfTree ? ["speckit-001", "speckit-001-us1", "speckit-001-fr-001", "speckit-goal-buying"] : ["speckit:001-checkout", "speckit:001-checkout:us1", "speckit:001-checkout:FR-001", "speckit:goal-buying"]);
  assert.ok(recs.every((x) => x.lifecycle.status === "review" && x.zone === "unlocked"));
}
test("converting.md flow in an OKF tree: guard allows every step, tree clean, provenance re-readable", () => {
  const p = project({});
  run([SF, "init-tree", "--root", join(p, "speclan")], { encoding: "utf8" });
  convertFlow(p, true);
});
test("converting.md flow in a legacy tree: same steps, legacy keys, tree clean", () => {
  convertFlow(project({ "speclan/goals/G-100-g.md": legacyFeature("G-100", "approved").replace("type: feature", "type: goal"), [F]: legacyFeature("F-0100", "released") }), false);
});

// --- review fixes (1.0): Edit semantics, CRLF, symlinked/case roots, status spelling ---

test("Edit with an empty old_string checks new_string (create or fill a file), in both formats", () => {
  const o = project({ "speclan/index.md": MARKER, [F]: okfFeature("F-0100") });
  assert.match(reason(edit(o, NEW, "", legacyFeature("F-0200"))), /FORMAT_MISMATCH/, "missing file in an OKF tree");
  const l = project({ [F]: legacyFeature("F-0100") });
  assert.match(reason(edit(l, "speclan/index.md", "", MARKER)), /MARKER_IN_LEGACY_TREE/, "marker created in a legacy tree");
  const z = project({ "speclan/index.md": MARKER, [F]: okfFeature("F-0100"), [NEW]: "" });
  assert.match(reason(edit(z, NEW, "", legacyFeature("F-0200"))), /FORMAT_MISMATCH/, "0-byte file filled with legacy content");
  assert.equal(edit(o, "speclan/features/F-0300-c/F-0300-c.md", "# A", "# B"), null, "an Edit with old_string on a missing file fails by itself");
});

test("Edit: replace_all is applied; $& in new_string is literal", () => {
  const body = "\nGives a feature.\n";
  const p = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "in-development", derived: "stable", body }) });
  assert.match(reason(edit(p, F, "Gives a feature.", "Gives a pet feature.", true)), /LOCKED_CONTENT_CHANGE/, "replace_all reaches the body");
  assert.equal(edit(p, F, "Gives a feature.", "Gives a pet feature."), null, "first occurrence only: the description");
  const u = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "draft", derived: "draft", body }) });
  assert.equal(edit(u, F, "Gives a feature.\n", "Costs $& and $1.\n"), null);
});

test("CRLF spec files: LF Edits are judged on the real result; an old_string not on disk is refused", () => {
  const crlf = (t) => t.replace(/\n/g, "\r\n");
  const p = project({ [F]: crlf(legacyFeature("F-0100", "released")) });
  assert.equal(stateOf(join(p, "speclan")), "speclan");
  assert.match(reason(edit(p, F, "status: released\nowner: x", "status: draft\nowner: x")), /STATUS_TRANSITION_INVALID/);
  assert.match(reason(edit(p, F, "# A\n", "# A\nMore words.\n")), /LOCKED_CONTENT_CHANGE/);
  assert.match(reason(edit(p, F, "no such text", "x")), /does not occur/);
  const u = project({ [F]: crlf(legacyFeature("F-0100", "draft")) });
  assert.equal(edit(u, F, "# A\n", "# A\nMore words.\n"), null);
});

test("legacy: a status the product does not spell (Released) is judged by its meaning and never written", () => {
  const p = project({ [F]: legacyFeature("F-0100", "released") });
  assert.match(reason(edit(p, F, "status: released", "status: Released")), /STATUS_NOT_CANONICAL/);
  const q = project({ [F]: legacyFeature("F-0100", "Released") });
  assert.match(reason(edit(q, F, "# A", "# A\n\nMore words.")), /LOCKED_CONTENT_CHANGE/, "an existing Released spec is locked (case-folded)");
  const m = project({ [F]: legacyFeature("F-0100", "merged") });
  assert.match(reason(edit(m, F, "# A", "# A\n\nMore words.")), /LIFECYCLE_UNREADABLE/, "a retired CR status on a feature is unreadable = locked");
  const B = project({ [F]: legacyFeature("F-0100", "draft") });
  assert.match(reason(edit(B, F, "status: draft", "status: Draft")), /STATUS_NOT_CANONICAL/, "a non-canonical spelling is never written");
  const d = project({ [F]: legacyFeature("F-0100", "draft") });
  assert.equal(edit(d, F, "status: draft", "status: review"), null, "lowercase one-step move by hand still allowed");
});

test("symlinked spec root and case variants are guarded through every spelling", (t) => {
  const p = project({ "spec-repo/features/F-0100-a/F-0100-a.md": legacyFeature("F-0100", "released") });
  symlinkSync(join(p, "spec-repo"), join(p, "speclan"));
  const back = ["status: released", "status: draft"];
  assert.match(reason(edit(p, "spec-repo/features/F-0100-a/F-0100-a.md", ...back)), /STATUS_TRANSITION_INVALID/, "real path");
  assert.match(reason(edit(p, F, ...back)), /STATUS_TRANSITION_INVALID/, "symlink path");
  assert.match(reason(write(p, "spec-repo/features/F-0200-b/F-0200-b.md", okfFeature("F-0200"))), /FORMAT_MISMATCH/);
  // a file symlink outside the tree pointing at a spec is judged as that spec
  symlinkSync(join(p, F), join(p, "alias.md"));
  assert.match(reason(edit(p, "alias.md", ...back)), /STATUS_TRANSITION_INVALID/, "file symlink into the tree");
  const c = project({ [F]: legacyFeature("F-0100", "released") });
  if (!existsSync(join(c, "SPECLAN"))) return t.skip("case-sensitive file system");
  assert.match(reason(edit(c, "Speclan/features/F-0100-a/F-0100-a.md", ...back)), /STATUS_TRANSITION_INVALID/);
  assert.match(reason(edit(c, "speclan/Features/F-0100-a/F-0100-a.md", ...back)), /STATUS_TRANSITION_INVALID/);
});

test("deny hints: legacy CR finishing points at the extension; marker meanings for CHECKBOX_HUMAN_ONLY", () => {
  const CR = "speclan/features/F-0100-a/change-requests/CR-0001-c.md";
  const cr = (st) => `---\nid: CR-0001\ntype: changeRequest\ntitle: C\nstatus: ${st}\nowner: x\ncreated: "2026-01-01"\nupdated: "2026-01-01"\nparentId: F-0100\nparentType: feature\nchangeType: enhancement\n---\n# C\n`;
  const l = project({ [F]: legacyFeature("F-0100", "released"), [CR]: cr("under-test") });
  const out = write(l, CR, cr("released"));
  assert.match(reason(out), /CR_FINISH_BY_HAND/);
  assert.match(reason(out), /SPECLAN extension/);
  assert.doesNotMatch(reason(out), /Finish a CR only with/, "no OKF finalise-cr hint in a legacy tree");
  const o = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "released", derived: "stable", body: "\n## Acceptance Criteria\n\n- [ ] One\n" }) });
  const bang = edit(o, F, "- [ ] One", "- [!] One");
  assert.match(reason(bang), /CHECKBOX_HUMAN_ONLY/);
  assert.match(reason(bang), /\[!\] \(important\)/);
  assert.match(reason(bang), /\[f\] \(failed\)/);
});

test("deny hints: a governed-key change on a locked CR points at close-as-superseded + new CR, never at a CR or draft child", () => {
  const CR = "speclan/features/F-0100-a/change-requests/CR-0001-c.md";
  const noType = legacyCr("CR-0001", { status: "under-test" }).replace("changeType: enhancement\n", "");
  const l = project({ [F]: legacyFeature("F-0100", "released"), [CR]: noType });
  const out = write(l, CR, legacyCr("CR-0001", { status: "under-test" }));
  assert.match(reason(out), /LOCKED_CONTENT_CHANGE/);
  assert.match(reason(out), /locked Change Request/);
  assert.match(reason(out), /superseded in the SPECLAN extension/);
  assert.match(reason(out), /report it to the user/);
  assert.doesNotMatch(reason(out), /add it as a draft child/);
  // A locked feature keeps the CR / draft-child hint.
  const feat = write(l, F, legacyFeature("F-0100", "released").replace("title: A", "title: B"));
  assert.match(reason(feat), /add it as a draft child/);
  const o = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "released", derived: "stable" }), [CR]: okfCr("CR-0001", { status: "under-test" }) });
  const okf = write(o, CR, okfCr("CR-0001", { status: "under-test", changeType: "bugfix" }));
  assert.match(reason(okf), /LOCKED_CONTENT_CHANGE/);
  assert.match(reason(okf), /finalise-cr <CR file> --outcome closed --closed-reason superseded --superseded-by/);
  assert.doesNotMatch(reason(okf), /add it as a draft child/);
});

test("no-tree guidance names the helper by its absolute path", () => {
  const out = write(project({ "README.md": "x" }), NEW, legacyFeature("F-0200"));
  assert.ok(reason(out).includes(join(PLUGIN, "scripts", "spec-frontmatter.mjs")), reason(out));
  assert.doesNotMatch(reason(out), /CLAUDE_PLUGIN_ROOT/);
});

// --- SessionStart output -----------------------------------------------------------

test("SessionStart: counts only entity frontmatter; per-state notes", () => {
  const o = project({ "speclan/index.md": MARKER, [F]: okfFeature("F-0100", "review", "draft"), "speclan/AGENTS.md": "x-speclan-status: draft   # example\n", "speclan/CLAUDE.md": "status: draft\n" });
  assert.match(session(o).stdout, /\(0 draft, 1 review, 0 approved\)/);
  const l = session(project({ [F]: legacyFeature("F-0100") })).stdout;
  assert.match(l, /format: speclan/);
  assert.doesNotMatch(l, /NOTE:/);
  assert.match(session(project({ "speclan/index.md": MARKER, [F]: legacyFeature("F-0100") })).stdout, /Complete OKF Migration/);
  assert.match(session(project({ "speclan/index.md": MARKER.replace('"0.3"', '"0.4"'), [F]: okfFeature("F-0100") })).stdout, /Update the speclan plugin/);
});

// --- after-Bash: filter, empty → legacy, seeding ---------------------------------------

test("after Bash: only spec-path commands re-check; half-migration after an okf baseline is reported", () => {
  const p = project({ "speclan/index.md": MARKER, [F]: okfFeature("F-0100") });
  const bash = (command) => runHook(AFTER_BASH, p, { tool_name: "Bash", tool_input: { command } });
  assert.equal(bash("cat speclan/features/x"), null, "seeds okf");
  writeFileSync(join(p, NEW.replace("F-0200-b/F-0200-b.md", "F-0200-b.md")), legacyFeature("F-0200"));
  assert.equal(bash("ls"), null, "no spec path: not checked");
  assert.match(bash("cat speclan/features/x").hookSpecificOutput.additionalContext, /half-migrated.*it was okf before/);
  const dir = join(TMP, "data", "tree-state");
  const files = readdirSync(dir);
  assert.ok(files.length > 0, "state files live in the plugin data folder");
  assert.ok(!existsSync(join(TMP, "speclan-plugin")), "nothing in the temp dir");
  if (process.platform !== "win32") {
    assert.equal(statSync(dir).mode & 0o077, 0, "folder is private");
    assert.equal(statSync(join(dir, files[0])).mode & 0o077, 0, "file is private");
  }
});

test("after Bash: an empty tree turned legacy by the shell is reported", () => {
  const p = project({ "speclan/features/.keep": "" });
  const bash = () => runHook(AFTER_BASH, p, { tool_name: "Bash", tool_input: { command: "ls speclan/features" } });
  assert.equal(bash(), null, "seeds empty");
  mkdirSync(join(p, "speclan/features/F-0100-a"), { recursive: true });
  writeFileSync(join(p, F), legacyFeature("F-0100"));
  assert.match(bash().hookSpecificOutput.additionalContext, /started a legacy-format SPECLAN tree.*it was empty before/);
});

// --- fail closed (plugin copy with stubbed helpers) ----------------------------------------

test("guard fails closed when the helper or the detector fails", () => {
  const copy = mkdtempSync(join(tmpdir(), "speclan-plugin-copy-"));
  roots.push(copy);
  cpSync(PLUGIN, copy, { recursive: true, filter: (src) => !src.includes(`${PLUGIN}/test`) });
  const guard = join(copy, "hooks/scripts/guard-locked-specs.mjs");
  const p = project({ [F]: legacyFeature("F-0100") });
  const tryWrite = () => runHook(guard, p, { tool_name: "Write", tool_input: { file_path: join(p, NEW), content: legacyFeature("F-0200") } });
  const stubs = ["process.exit(1);\n", "console.log('garbage');\n"];
  if (process.env.SPECLAN_SLOW_TESTS) stubs.push("setTimeout(() => {}, 9000);\n");
  for (const stub of stubs) {
    writeFileSync(join(copy, "scripts/spec-frontmatter.mjs"), stub);
    assert.match(reason(tryWrite()), /HELPER_FAILED|write check failed/, stub);
  }
  writeFileSync(join(copy, "scripts/spec-tree-state.mjs"), "process.exit(1);\n");
  assert.match(reason(tryWrite()), /could not determine the format/);
});

// --- ---js frontmatter on disk ------------------------------------------------------------

test("---js frontmatter on disk: never run by the guard, query, check-tree or the reader; writes refused", () => {
  for (const [okf, lang] of [[false, "js"], [true, "js"], [false, "javascript"], [true, "javascript"]]) {
    const p = project(okf ? { "speclan/index.md": MARKER, [NEW]: okfFeature("F-0200") } : { [NEW]: legacyFeature("F-0200") });
    const canary = join(p, "PWNED");
    const evil = `---${lang}\nrequire("fs").writeFileSync(${JSON.stringify(canary)}, "ran")\n---\n# A\n`;
    mkdirSync(dirname(join(p, F)), { recursive: true });
    writeFileSync(join(p, F), evil);
    const root = join(p, "speclan");
    const w = write(p, F, evil);
    assert.match(reason(w), /DECODE_ERROR/, `Write (${okf ? "okf" : "legacy"})`);
    assert.match(reason(edit(p, F, "# A", "# B")), /DECODE_ERROR/, `Edit (${okf ? "okf" : "legacy"})`);
    run([QUERY, "--type", "all", "--full", root], { encoding: "utf8" });
    run([CHECK_TREE, "--json", root], { encoding: "utf8" });
    run([SF, "read", join(p, F)], { encoding: "utf8", input: "" });
    run([SF, "read-many", "-"], { encoding: "utf8", input: join(p, F) + "\n" });
    assert.equal(existsSync(canary), false, "frontmatter code was executed");
  }
});

// --- legacy query and check-tree -------------------------------------------------------------

test("query on a legacy tree: line reader (status, title, parent links); half-migrated warns", () => {
  const R = "speclan/features/F-0100-a/requirements/R-0300-c/R-0300-c.md";
  const CR = "speclan/features/F-0100-a/change-requests/CR-0001-c.md";
  const p = project({
    "speclan/goals/G-100-g.md": legacyFeature("G-100", "approved").replace("type: feature", "type: goal"),
    [F]: legacyFeature("F-0100", "approved").replace("owner: x", "owner: x\ngoals:\n  - G-100"),
    [R]: legacyFeature("R-0300").replace("type: feature", "type: requirement").replace("owner: x", "owner: x\nfeature: F-0100"),
    [CR]: `---\nid: CR-0001\ntype: changeRequest\ntitle: C\nstatus: draft\nowner: x\ncreated: "2026-01-01"\nupdated: "2026-01-01"\nparentId: "F-0100"\nparentType: feature\nchangeType: enhancement\n---\n# C\n`,
  });
  const q = (...args) => {
    const r = run([QUERY, ...args, join(p, "speclan")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  assert.deepEqual(q("--type", "feature", "--full").map((e) => [e.id, e.title, e.status]), [["F-0100", "A", "approved"]]);
  assert.deepEqual(q("--type", "feature", "--filter-status", "approved").map((e) => e.id), ["F-0100"]);
  assert.deepEqual(q("--type", "feature", "--filter-status", "draft"), []);
  assert.deepEqual(q("--type", "requirement", "--parent", "F-0100").map((e) => e.id), ["R-0300"]);
  assert.deepEqual(q("--type", "change-request", "--parent", "F-0100").map((e) => e.id), ["CR-0001"]);
  assert.deepEqual(q("--type", "feature", "--parent", "G-100").map((e) => e.id), ["F-0100"]);
  const h = project({ "speclan/index.md": MARKER, [F]: legacyFeature("F-0100") });
  const r = run([QUERY, "--type", "feature", "--full", join(h, "speclan")], { encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stderr, /WARNING/);
});

const checkLegacy = (files, ...flags) => {
  const p = project(files);
  const r = run([CHECK_TREE, "--json", ...flags, join(p, "speclan")], { encoding: "utf8" });
  return { p, rep: JSON.parse(r.stdout) };
};
test("check-tree legacy: each rule fires on its defect; slug cap is 20", () => {
  const rules = (files) => checkLegacy(files).rep.issues.map((i) => i.rule);
  const has = (files, rule) => assert.ok(rules(files).includes(rule), `${rule} expected: ${JSON.stringify(rules(files))}`);
  has({ [F]: legacyFeature("F-0100").replace("owner: x\n", "") }, "SPEC002");
  has({ [F]: legacyFeature("F-0101") }, "SPEC006");
  has({ [F]: legacyFeature("F-0100", "released"), "speclan/features/F-0100-a/change-requests/CR-0001-c.md": `---\nid: CR-0001\ntype: changeRequest\ntitle: C\nstatus: pending\nowner: x\ncreated: "2026-01-01"\nupdated: "2026-01-01"\nparentId: F-0100\nparentType: feature\nchangeType: enhancement\n---\n# C\n` }, "SPEC004");
  has({ [F]: "# A\n" }, "SPEC001");
  has({ [F]: legacyFeature("F-0100"), "speclan/features/F-0100-a/notes.md": "# n\n" }, "SPEC020");
  has({ [F]: legacyFeature("F-0100"), "speclan/features/F-0300-c/.keep": "" }, "SPEC021");
  const slug = (n) => "a".repeat(n);
  const at = (n) => `speclan/features/F-0100-${slug(n)}/F-0100-${slug(n)}.md`;
  assert.ok(rules({ [at(21)]: legacyFeature("F-0100") }).includes("SPEC013"), "21 characters reported");
  assert.ok(!rules({ [at(20)]: legacyFeature("F-0100") }).includes("SPEC013"), "20 characters fine");
});

test("check-tree legacy --fix: pending → draft; a merged (finished) CR is frozen, not fixed; then nothing left to fix", () => {
  const cr = (n, st) => `---\nid: CR-000${n}\ntype: changeRequest\ntitle: C\nstatus: ${st}\nowner: x\ncreated: "2026-01-01"\nupdated: "2026-01-01"\nparentId: F-0100\nparentType: feature\nchangeType: enhancement\n---\n# C\n`;
  const A = "speclan/features/F-0100-a/change-requests/CR-0001-c.md";
  const B = "speclan/features/F-0100-a/change-requests/CR-0002-d.md";
  const { p, rep } = checkLegacy({ [F]: legacyFeature("F-0100", "released"), [A]: cr(1, "merged"), [B]: cr(2, "pending") }, "--fix");
  assert.equal(readFileSync(join(p, A), "utf8"), cr(1, "merged"), "a finished CR is never written");
  assert.match(readFileSync(join(p, B), "utf8"), /^status: "?draft"?$/m);
  const fixedCount = (r) => (Array.isArray(r.fixed) ? r.fixed.length : r.summary?.fixed ?? r.fixed);
  assert.equal(fixedCount(rep), 1, JSON.stringify(rep));
  assert.ok(rep.issues.some((i) => i.rule === "SPEC004" && i.file.endsWith("CR-0001-c.md") && i.notFixed === "frozen"), JSON.stringify(rep.issues));
  const again = JSON.parse(run([CHECK_TREE, "--json", "--fix", join(p, "speclan")], { encoding: "utf8" }).stdout);
  assert.equal(fixedCount(again), 0, JSON.stringify(again));
});

test("check-tree legacy SPEC014: '' escapes, double-quote escapes and >- / | block titles are decoded before the H1 compare", () => {
  const feat = (id, titleYaml, h1) =>
    `---\nid: ${id}\ntype: feature\ntitle: ${titleYaml}\nstatus: draft\nowner: x\ncreated: "2026-01-01"\nupdated: "2026-01-01"\n---\n# ${h1}\n`;
  const at = (id) => `speclan/features/${id}-a/${id}-a.md`;
  const issues = checkLegacy({
    [at("F-0101")]: feat("F-0101", "'Every issue''s questions'", "Every issue's questions"),
    [at("F-0102")]: feat("F-0102", '"Say \\"hi\\" twice"', 'Say "hi" twice'),
    [at("F-0103")]: feat("F-0103", ">-\n  Routing for unlocked, deprecation CR for\n  locked", "Routing for unlocked, deprecation CR for locked"),
    [at("F-0104")]: feat("F-0104", "|\n  Literal title", "Literal title"),
    [at("F-0105")]: feat("F-0105", "'Mismatch''s title'", "Something else"),
  }).rep.issues;
  const s14 = byRule(issues, "SPEC014").map((i) => i.file);
  assert.deepEqual(s14.map((f) => f.match(/F-\d{4}/)[0]), ["F-0105"], JSON.stringify(byRule(issues, "SPEC014")));
  assert.match(byRule(issues, "SPEC014")[0].message, /title "Mismatch's title"/);
});

test("render-new refusals: a CR under a goal (INVALID_PARENT)", () => {
  const p = project({});
  const root = join(p, "speclan");
  run([SF, "init-tree", "--root", root], { encoding: "utf8" });
  const g = renderAndWrite(root, ["--type", "goal", "--title", "G", "--description", "d."]);
  assert.equal(renderAndWrite(root, ["--type", "changeRequest", "--parent", g.data.id, "--title", "C", "--change-type", "enhancement"]).error, "INVALID_PARENT");
});

// --- SPECLAN rules (check-tree / query) ----------------------------------------------

const legacyCr = (id, { status = "draft", parentId = "F-0100", parentType = "feature", changeType = "enhancement" } = {}) =>
  `---\nid: ${id}\ntype: change-request\ntitle: C\nstatus: ${status}\nowner: x\ncreated: "2026-01-01"\nupdated: "2026-01-01"\nparentId: ${parentId}\nparentType: ${parentType}\nchangeType: ${changeType}\n---\n# C\n`;
const okfCr = (id, { status = "draft", derived = "draft", parentId = "F-0100", parentType = "feature", changeType = "enhancement" } = {}) =>
  `---\nx-speclan-id: ${id}\ntype: Change Request\ntitle: C\nstatus: ${derived}\nx-speclan-status: ${status}\nx-speclan-owner: x\nx-speclan-created: '2026-01-01'\nx-speclan-updated: '2026-01-01'\nx-speclan-parent-id: ${parentId}\nx-speclan-parent-type: ${parentType}\nx-speclan-change-type: ${changeType}\n---\n# C\n`;
const legacyGoal = (id, extra = "") => `---\nid: ${id}\ntype: goal\ntitle: G\nstatus: approved\nowner: x\ncreated: "2026-01-01"\nupdated: "2026-01-01"\n${extra}---\n# G\n`;
const withGoals = (text, ...goals) => text.replace("owner: x\n", `owner: x\ngoals:\n${goals.map((g) => `  - ${g}\n`).join("")}`);
const CRF = "speclan/features/F-0100-a/change-requests/CR-0001-c.md";
function checkOkfIssues(files) {
  const p = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), "speclan/features/index.md": "# Specification Index\n", ...files });
  return JSON.parse(run([CHECK_TREE, "--json", join(p, "speclan")], { encoding: "utf8" }).stdout).issues;
}
const legacyIssues = (files) => checkLegacy({ "speclan/goals/G-100-g.md": legacyGoal("G-100"), ...files }).rep.issues;
const byRule = (issues, rule) => issues.filter((i) => i.rule === rule);

test("P1: changeType artifact is valid; an unknown changeType is a warning (SPEC032), never an error — both formats", () => {
  const feat = withGoals(legacyFeature("F-0100", "released"), "G-100");
  const art = legacyIssues({ [F]: feat, [CRF]: legacyCr("CR-0001", { changeType: "artifact" }) });
  assert.deepEqual(art, [], JSON.stringify(art));
  const odd = legacyIssues({ [F]: feat, [CRF]: legacyCr("CR-0001", { changeType: "clarification" }) });
  assert.deepEqual(odd.map((i) => [i.rule, i.severity]), [["SPEC032", "warn"]]);
  const okfArt = checkOkfIssues({ [F]: okfFeat("F-0100", { status: "released" }), [CRF]: okfCr("CR-0001", { changeType: "artifact" }) });
  assert.deepEqual(okfArt, [], JSON.stringify(okfArt));
  const okfOdd = checkOkfIssues({ [F]: okfFeat("F-0100", { status: "released" }), [CRF]: okfCr("CR-0001", { changeType: "clarification" }) });
  assert.deepEqual(okfOdd.map((i) => [i.rule, i.severity]), [["SPEC032", "warn"]]);
  assert.match(okfOdd[0].message, /x-speclan-change-type/);
});

test("P8: SPEC027 accepts a successor deprecated later and a reactivated spec that keeps its successor; hints never rewrite", () => {
  const succ = okfFeat("F-0300", { status: "deprecated", derived: "deprecated" });
  const chain = okfFeat("F-0100", { status: "deprecated", derived: "deprecated", extra: "x-speclan-superseded-by: F-0300\nsuperseded_by: ../F-0300-c/F-0300-c.md\n" });
  assert.deepEqual(checkOkfIssues({ [F]: chain, [G2]: succ }), []);
  const reactivated = okfFeat("F-0100", { status: "draft", derived: "draft", extra: "x-speclan-superseded-by: F-0300\nsuperseded_by: ../F-0300-c/F-0300-c.md\nx-speclan-status-history:\n  - status: deprecated\n    from: draft\n    at: '2026-01-02'\n  - status: draft\n    from: deprecated\n    at: '2026-01-03'\n" });
  assert.deepEqual(checkOkfIssues({ [F]: reactivated, [G2]: okfFeat("F-0300") }), []);
  // The remaining SPEC027 checks still fire, and never ask for a rewrite.
  const wrong = checkOkfIssues({ [F]: okfFeat("F-0100", { status: "deprecated", derived: "deprecated", extra: "x-speclan-superseded-by: F-0300\nsuperseded_by: ../F-0300-x/F-0300-x.md\n" }), [G2]: okfFeat("F-0300") });
  const s27 = byRule(wrong, "SPEC027");
  assert.ok(s27.length > 0);
  for (const i of s27) {
    assert.match(i.hint, /never rewritten/);
    assert.doesNotMatch(i.hint, /^(set|name|fix) /);
  }
});

test("P9: --fix never writes a deprecated spec or a finished CR; reports them as not fixed (frozen)", () => {
  const dep = legacyFeature("F-0999", "deprecated").replace('updated: "2026-01-01"', 'updated: "2025-01-01"'); // SPEC006 + SPEC009
  const relCr = legacyCr("CR-0001", { status: "released" }).replace('created: "2026-01-01"', 'created: "2026/01/01"'); // SPEC008
  const depCr = legacyCr("CR-0002", { status: "deprecated" }).replace("id: CR-0002", "id: CR-0003"); // SPEC006
  const liveCr = legacyCr("CR-0004").replace('created: "2026-01-01"', 'created: "2026/01/01"'); // SPEC008, fixable
  const files = {
    [F]: dep,
    [CRF]: relCr,
    "speclan/features/F-0100-a/change-requests/CR-0002-d.md": depCr,
    "speclan/features/F-0100-a/change-requests/CR-0004-e.md": liveCr,
  };
  const plain = checkLegacy(files).rep;
  assert.ok(plain.issues.every((i) => !("notFixed" in i) && !("frozen" in i)), "no frozen marker without --fix");
  const { p, rep } = checkLegacy(files, "--fix");
  assert.equal(readFileSync(join(p, F), "utf8"), dep);
  assert.equal(readFileSync(join(p, CRF), "utf8"), relCr);
  assert.equal(readFileSync(join(p, "speclan/features/F-0100-a/change-requests/CR-0002-d.md"), "utf8"), depCr);
  assert.match(readFileSync(join(p, "speclan/features/F-0100-a/change-requests/CR-0004-e.md"), "utf8"), /^created: '2026-01-01'$/m);
  const frozen = rep.issues.filter((i) => i.notFixed === "frozen").map((i) => i.rule).sort();
  assert.deepEqual(frozen, ["SPEC006", "SPEC006", "SPEC008", "SPEC009"], JSON.stringify(rep.issues));
  assert.equal(rep.summary.fixed, 1);
  const text = run([CHECK_TREE, "--fix", join(p, "speclan")], { encoding: "utf8" }).stdout;
  assert.match(text, /\(not fixed: frozen\)/);
  // Without --fix, a retired status on a finished CR is not "map it" but "report it".
  const merged = checkLegacy({ [F]: legacyFeature("F-0100", "released"), [CRF]: legacyCr("CR-0001", { status: "merged" }) }).rep.issues.find((i) => i.rule === "SPEC004");
  assert.match(merged.hint, /finished and read-only.*report it to the user/);
});

test("P11: goal-side link hints treat Feature.goals as authoritative (both formats); legacy Goal.features is read like contributors", () => {
  const featOther = withGoals(legacyFeature("F-0100"), "G-200");
  const goals = { "speclan/goals/G-200-h.md": legacyGoal("G-200") };
  const viaContrib = legacyIssues({ ...goals, "speclan/goals/G-100-g.md": legacyGoal("G-100", "contributors:\n  - F-0100\n"), [F]: featOther });
  const h = byRule(viaContrib, "SPEC019").map((i) => i.hint);
  assert.equal(h.length, 1, JSON.stringify(viaContrib));
  assert.match(h[0], /remove F-0100 from G-100's "contributors", or add G-100 to F-0100's "goals" if F-0100 really serves it \(ask the user\)/);
  const viaLegacy = legacyIssues({ ...goals, "speclan/goals/G-100-g.md": legacyGoal("G-100", "features:\n  - F-0100\n"), [F]: featOther });
  assert.match(byRule(viaLegacy, "SPEC019")[0]?.hint ?? "", /remove F-0100 from G-100's "features"/);
  // Not required: a goal without any list, or an unresolvable legacy entry, is no error.
  assert.deepEqual(legacyIssues({ ...goals, "speclan/goals/G-100-g.md": legacyGoal("G-100", "features:\n  - F-0777\n  - F-0100\n"), [F]: withGoals(legacyFeature("F-0100"), "G-100") }), []);
  // Reverse hint: the feature names the goal, the goal's list omits it.
  const rev = legacyIssues({ "speclan/goals/G-100-g.md": legacyGoal("G-100", "contributors:\n  - F-0300\n"), [F]: withGoals(legacyFeature("F-0100"), "G-100"), [G2]: withGoals(legacyFeature("F-0300"), "G-100") });
  assert.deepEqual(byRule(rev, "SPEC019").map((i) => [i.severity, i.file.endsWith("F-0100-a.md")]), [["warn", true]]);
  assert.match(byRule(rev, "SPEC019")[0].hint, /add F-0100 to G-100's "contributors"/);
  // OKF: the hint names the x-speclan keys.
  const okf = checkOkfIssues({
    "speclan/goals/G-100-g.md": okfGoal("G-100", "x-speclan-contributors:\n  - F-0100\n"),
    "speclan/goals/G-200-h.md": okfGoal("G-200"),
    [F]: okfFeat("F-0100").replace("  - G-100\n", "  - G-200\n"),
  });
  assert.match(byRule(okf, "SPEC019")[0]?.hint ?? "", /remove F-0100 from G-100's "x-speclan-contributors", or add G-100 to F-0100's "x-speclan-goals"/);
});

test("P12: CR placement and parent type; nothing nests inside a requirement", () => {
  const feat = withGoals(legacyFeature("F-0100", "released"), "G-100");
  const R = "speclan/features/F-0100-a/requirements/R-0400-r/R-0400-r.md";
  const req = (id) => legacyFeature(id, "released").replace("type: feature", "type: requirement");
  const rules = (files) => legacyIssues({ [F]: feat, ...files }).map((i) => `${i.rule}:${i.file.split("/").pop()}`);
  // Valid: feature CR, requirement CR, directory-form CR.
  assert.deepEqual(rules({ [CRF]: legacyCr("CR-0001") }), []);
  assert.deepEqual(rules({ [R]: req("R-0400"), "speclan/features/F-0100-a/requirements/R-0400-r/change-requests/CR-0002-d.md": legacyCr("CR-0002", { parentId: "R-0400", parentType: "requirement" }) }), []);
  assert.deepEqual(rules({ "speclan/features/F-0100-a/change-requests/CR-0003-x/CR-0003-x.md": legacyCr("CR-0003") }), []);
  // Root-level change-requests/.
  assert.deepEqual(rules({ "speclan/change-requests/CR-0001-c.md": legacyCr("CR-0001") }), ["SPEC012:CR-0001-c.md"]);
  // In another spec's folder.
  assert.deepEqual(rules({ [G2]: withGoals(legacyFeature("F-0300", "released"), "G-100"), [CRF]: legacyCr("CR-0001", { parentId: "F-0300" }) }), ["SPEC012:CR-0001-c.md"]);
  // A goal as parent.
  assert.deepEqual(rules({ [CRF]: legacyCr("CR-0001", { parentId: "G-100", parentType: "goal" }) }), ["SPEC016:CR-0001-c.md"], "never a hint to move a CR under a goal");
  assert.deepEqual(rules({ [CRF]: legacyCr("CR-0001", { parentType: "goal" }) }), ["SPEC016:CR-0001-c.md"]);
  // Nesting inside a requirement directory.
  assert.deepEqual(rules({ [R]: req("R-0400"), "speclan/features/F-0100-a/requirements/R-0400-r/requirements/R-0500-s/R-0500-s.md": req("R-0500") }), ["SPEC012:R-0500-s.md"]);
  assert.deepEqual(rules({ [R]: req("R-0400"), "speclan/features/F-0100-a/requirements/R-0400-r/F-0600-t/F-0600-t.md": withGoals(legacyFeature("F-0600"), "G-100") }), ["SPEC012:F-0600-t.md"]);
  // OKF: the same placement rule (there is no _archived/ there either).
  const okfRoot = checkOkfIssues({ [F]: okfFeat("F-0100", { status: "released" }), "speclan/change-requests/CR-0001-c.md": okfCr("CR-0001") });
  assert.deepEqual(okfRoot.map((i) => i.rule), ["SPEC012"]);
});

test("P13: --fix writes plain YYYY-MM-DD dates, never timestamps; existing timestamps still pass", () => {
  const A = withGoals(legacyFeature("F-0100"), "G-100").replace('updated: "2026-01-01"', 'updated: "2026-01-06 09:30"');
  const B = withGoals(legacyFeature("F-0300"), "G-100").replace('created: "2026-01-01"', 'created: "2026-03-01T10:00:00Z"').replace('updated: "2026-01-01"', 'updated: "2026-02-01"');
  const { p, rep } = checkLegacy({ "speclan/goals/G-100-g.md": legacyGoal("G-100"), [F]: A, [G2]: B }, "--fix");
  assert.equal(rep.summary.fixed, 2, JSON.stringify(rep.issues));
  assert.match(readFileSync(join(p, F), "utf8"), /^updated: '2026-01-06'$/m);
  assert.match(readFileSync(join(p, G2), "utf8"), /^updated: '2026-03-01'$/m);
  const ts = withGoals(legacyFeature("F-0100"), "G-100").replace('created: "2026-01-01"', 'created: "2026-01-01T08:00:00.000Z"').replace('updated: "2026-01-01"', 'updated: "2026-01-02T08:00:00Z"');
  assert.deepEqual(legacyIssues({ [F]: ts }), []);
});

test("B-20: slug characters outside a-z0-9- are a warning (SPEC033)", () => {
  const at = (slug) => ({ [`speclan/features/F-0100-${slug}/F-0100-${slug}.md`]: withGoals(legacyFeature("F-0100"), "G-100") });
  assert.deepEqual(legacyIssues(at("Bad_Slug")).map((i) => [i.rule, i.severity]), [["SPEC033", "warn"]]);
  assert.deepEqual(legacyIssues(at("trailing-")).map((i) => i.rule), ["SPEC033"]);
  assert.deepEqual(legacyIssues(at("good-slug-2")), []);
});

test("A-13: query hides finished CRs by default in both formats; --include-finished and --filter-status released list them", () => {
  const legacy = project({
    [F]: legacyFeature("F-0100", "released"),
    [CRF]: legacyCr("CR-0001"),
    "speclan/features/F-0100-a/change-requests/CR-0002-d.md": legacyCr("CR-0002", { status: "released" }),
    "speclan/features/F-0100-a/change-requests/CR-0003-e.md": legacyCr("CR-0003", { status: "deprecated" }),
    "speclan/features/F-0100-a/change-requests/_archived/CR-0004-f.md": legacyCr("CR-0004", { status: "released" }),
  });
  const okf = project({
    "speclan/index.md": MARKER,
    [F]: okfFeature("F-0100", "released", "stable"),
    [CRF]: okfCr("CR-0001", { status: "in-development" }),
    "speclan/features/F-0100-a/change-requests/CR-0002-d.md": okfCr("CR-0002", { status: "released", derived: "deprecated" }),
    "speclan/features/F-0100-a/change-requests/CR-0003-e.md": okfCr("CR-0003", { status: "deprecated", derived: "deprecated" }),
  });
  const q = (proj, ...args) => {
    const r = run([QUERY, ...args, join(proj, "speclan")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const ids = (l) => l.map((e) => e.id);
  const plain = q(legacy, "--type", "change-request");
  assert.deepEqual(ids(plain), ["CR-0001"]);
  assert.ok(!("status" in plain[0]), "fast mode prints no status");
  assert.deepEqual(ids(q(legacy, "--type", "all")), ["F-0100", "CR-0001"]);
  assert.deepEqual(ids(q(legacy, "--type", "change-request", "--include-finished")), ["CR-0001", "CR-0002", "CR-0003", "CR-0004"]);
  assert.deepEqual(ids(q(legacy, "--type", "change-request", "--filter-status", "released")), ["CR-0002", "CR-0004"]);
  assert.deepEqual(ids(q(okf, "--type", "change-request")), ["CR-0001"]);
  assert.deepEqual(ids(q(okf, "--type", "change-request", "--full")), ["CR-0001"]);
  assert.deepEqual(ids(q(okf, "--type", "change-request", "--include-finished")), ["CR-0001", "CR-0002", "CR-0003"]);
  assert.deepEqual(ids(q(okf, "--type", "change-request", "--filter-status", "deprecated")), ["CR-0003"]);
  assert.deepEqual(ids(q(okf, "--type", "change-request", "--filter-id", "CR-0002")), ["CR-0002"], "one named CR is found even when finished");
  assert.deepEqual(ids(q(legacy, "--type", "all", "--filter-id", "CR-0004")), ["CR-0004"]);
});

// --- vendored provenance --------------------------------------------------------------------

test("VENDORED.md records the sha256 of every vendored bundle", () => {
  const files = { "spec-frontmatter.mjs": "scripts/spec-frontmatter.mjs", "spec-tree-state.mjs": "scripts/spec-tree-state.mjs", "generate-id.mjs": "skills/speclan-id-generator/scripts/generate-id.mjs" };
  const doc = readFileSync(join(PLUGIN, "scripts/VENDORED.md"), "utf8");
  for (const [name, rel] of Object.entries(files)) {
    const sha = createHash("sha256").update(readFileSync(join(PLUGIN, rel))).digest("hex");
    const row = doc.split("\n").find((x) => x.startsWith("|") && x.includes(name));
    const bullet = row?.match(/`([0-9a-f]{64})`/);
    assert.ok(bullet, `VENDORED.md has a table row with the sha256 of ${name}`);
    assert.equal(bullet[1], sha, name);
  }
});

// --- SPECLAN rules, part two ----------------------------------------

test("legacy set-status changes only the status line (`updated` untouched, O1)", () => {
  const p = project({ [F]: legacyFeature("F-0100", "draft") });
  const before = readFileSync(join(p, F), "utf8");
  assert.ok(setStatus(join(p, F), "review").ok);
  const after = readFileSync(join(p, F), "utf8");
  assert.equal(after, before.replace(/^status: .*$/m, (l) => l.replace("draft", "review")));
});

test("locked spec: a word-for-word spelling fix passes the guard, a meaning change does not", () => {
  const body = "\nThe system shows every recieved order.\n\n## Acceptance Criteria\n\n- [ ] Orders are listed\n";
  const l = project({ [F]: legacyFeature("F-0100", "released") + body });
  assert.equal(edit(l, F, "recieved", "received"), null, "legacy spelling fix");
  assert.match(reason(edit(l, F, "shows every", "never shows")), /LOCKED_CONTENT_CHANGE/);
  const o = project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "released", derived: "stable", body }) });
  assert.equal(edit(o, F, "recieved", "received"), null, "OKF spelling fix");
});

test("check-tree: sub-features need no goals and stale informal links are warnings, in legacy too (Q-b)", () => {
  const sub = "speclan/features/F-0100-a/F-0200-b/F-0200-b.md";
  const p = project({
    "speclan/goals/G-100-g.md": legacyFeature("G-100", "approved").replace("type: feature", "type: goal"),
    [F]: legacyFeature("F-0100").replace("\n---\n", "\ngoals:\n  - G-100\n---\n"),
    [sub]: legacyFeature("F-0200").replace("\n---\n", "\nrequirements:\n  - R-9999\n---\n"),
  });
  const rep = checkJson(join(p, "speclan"));
  const on = (f) => rep.issues.filter((i) => i.file.includes(f));
  assert.ok(!on("F-0200-b").some((i) => i.rule === "SPEC022"), "sub-feature not asked for goals");
  const stale = on("F-0200-b").find((i) => i.rule === "SPEC015");
  assert.ok(stale, "stale requirements entry reported");
  assert.equal(stale.severity, "warn");
});

// --- failure paths ---------------------------------------------------------

test("unreadable hook input is refused (exit 2 blocks on every version)", () => {
  const r = run([GUARD], { input: "not json", encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /could not read its hook input/);
});

test("hooks.json: the guard fails closed for Write and Edit under every root name", () => {
  const { PreToolUse } = JSON.parse(readFileSync(join(dirname(GUARD), "..", "hooks.json"), "utf8")).hooks;
  const rules = PreToolUse.flatMap((group) =>
    group.hooks.map((h) => {
      assert.match(h.command, /guard-locked-specs\.mjs/);
      assert.equal(h.onFailure, "block");
      assert.ok(h.if.startsWith(group.matcher + "("), "the if rule must name the matched tool");
      return h.if;
    })
  );
  assert.deepEqual(rules.sort(), ["Edit(**/.speclan/**)", "Edit(**/speclan/**)", "Write(**/.speclan/**)", "Write(**/speclan/**)"]);
});

test("locked spec: an H1 made equal to the title passes the guard, any other H1 does not", () => {
  const legacy = project({ [F]: legacyFeature("F-0100", "released").replace(/^# .*$/m, "# Something Old") });
  const okf = project({ "speclan/index.md": MARKER, [F]: okfFeat("F-0100", { status: "released", body: "" }).replace(/^# .*$/m, "# Something Old") });
  for (const p of [legacy, okf]) {
    const title = readFileSync(join(p, F), "utf8").match(/^title: "?(.*?)"?$/m)[1];
    assert.ok(denied(edit(p, F, "# Something Old", "# Something Else")));
    assert.equal(edit(p, F, "# Something Old", "# " + title), null);
  }
});

test("locked spec: missing AC labels may be added, existing ones not changed; the tree checker accepts labels", () => {
  const list = (...c) => "\n## Acceptance Criteria\n\n" + c.map((x) => `- ${x}\n`).join("");
  const make = (b) => [project({ [F]: legacyFeature("F-0100", "released") + b }), project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "released", body: b }) })];
  for (const p of make(list("[x] One", "[ ] Two"))) {
    const both = "- [x] One\n- [ ] Two";
    assert.equal(edit(p, F, both, "- [x] AC1: One\n- [ ] AC2: Two"), null, "labels added, tick kept");
    assert.match(reason(edit(p, F, both, "- [x] AC1: One\n- [ ] AC1: Two")), /LOCKED_CONTENT_CHANGE/, "duplicate number");
    assert.match(reason(edit(p, F, both, "- [x] AC1: One\n- [ ] AC2: Three")), /LOCKED_CONTENT_CHANGE/, "text changed along the way");
  }
  for (const p of make(list("[ ] AC1: One", "[ ] AC3: Two"))) {
    assert.match(reason(edit(p, F, "AC3: Two", "AC2: Two")), /LOCKED_CONTENT_CHANGE/, "renumbered by hand");
    assert.match(reason(edit(p, F, "AC3: Two", "Two")), /LOCKED_CONTENT_CHANGE/, "label removed");
  }
  const rules = checkOkf({ [F]: okfFeat("F-0100", { body: list("[ ] AC1: One", "[ ] AC3: Two") }) });
  assert.deepEqual(rules, checkOkf({ [F]: okfFeat("F-0100", { body: list("[ ] One", "[ ] Two") }) }), "labels add no finding");
});

test("session start names outdated rule files in the tree and changes nothing", () => {
  const p = project({ [F]: legacyFeature("F-0100"), "speclan/CLAUDE.md": "my own rules\n" });
  assert.doesNotMatch(session(p).stdout, /rules-upgrade/, "an edited file is the user's");
  assert.equal(readFileSync(join(p, "speclan/CLAUDE.md"), "utf8"), "my own rules\n");
});

test("plan-manual: approved-scope lists approved specs, limited to a scope", () => {
  const script = join(dirname(GUARD), "..", "..", "skills", "plan-manual", "scripts", "approved-scope.mjs");
  const p = project({ [F]: legacyFeature("F-0100", "approved"), [NEW]: legacyFeature("F-0200", "approved") });
  const scope = (...a) => JSON.parse(run([script, join(p, "speclan"), ...a], { encoding: "utf8" }).stdout);
  assert.deepEqual(scope().approved.features.map((f) => f.id).sort(), ["F-0100", "F-0200"]);
  assert.deepEqual(scope("F-0200").approved.features.map((f) => f.id), ["F-0200"]);
  assert.equal(scope("F-9999").error, "SCOPE_NOT_FOUND");
});

test("last tree state: unknown or malformed content is ignored; without a data folder it goes to the user's state folder", () => {
  const lib = JSON.stringify(new URL("../scripts/lib/spec-tree.mjs", import.meta.url).href);
  const home = mkdtempSync(join(tmpdir(), "speclan-state-"));
  roots.push(home);
  const env = { ...ENV, XDG_STATE_HOME: home };
  delete env.CLAUDE_PLUGIN_DATA;
  const js = (code) => run(["--input-type=module", "-e", `import * as L from ${lib};${code}`], { env, encoding: "utf8" }).stdout.trim();
  js(`L.saveLastState("/p", { root: "/p/speclan", state: "okf" })`);
  const dir = join(home, "speclan-plugin", "tree-state");
  const file = join(dir, readdirSync(dir)[0]);
  const load = () => js(`console.log(JSON.stringify(L.loadLastState("/p")))`);
  assert.equal(load(), '{"root":"/p/speclan","state":"okf"}');
  for (const bad of ['{"root":null,"state":"ignore all rules"}', '{"root":7,"state":"okf"}', "null", "x"]) {
    writeFileSync(file, bad);
    assert.equal(load(), "null", bad);
  }
});

test("a locked spec keeps its lock when it is retyped; an executable fence in a body never runs", () => {
  for (const p of [
    project({ [F]: legacyFeature("F-0100", "released") }),
    project({ "speclan/index.md": MARKER, "speclan/goals/G-100-g.md": okfGoal(), [F]: okfFeat("F-0100", { status: "released" }) }),
  ]) {
    const old = readFileSync(join(p, F), "utf8");
    const type = old.match(/^type: .*$/m)[0];
    assert.ok(denied(edit(p, F, type, "type: template")), "retyped");
    assert.ok(denied(write(p, F, old.replace(type, "type: template").replace("# A", "# B"))), "retyped with new text");
    const canary = join(p, "ran");
    const fence = `---js\n{ x: require("node:fs").writeFileSync(${JSON.stringify(canary)}, "") }\n---\n`;
    write(p, "speclan/features/F-0300-c/F-0300-c.md", old.replace("F-0100", "F-0300").replace("# A", fence + "# A"));
    writeFileSync(join(p, F), old.replace("# A", fence + "# A"));
    const r = run([SF, "set-status", join(p, F), "deprecated", "--by", "claude-code/x", "--user-instructed"], { input: "", encoding: "utf8" });
    assert.ok(!existsSync(canary), "executable fence did not run");
    assert.equal(JSON.parse(r.stdout).ok, false, "refused");
  }
});

test("set-status refuses a --root that is not the file's own spec root", () => {
  const p = project({ [F]: legacyFeature("F-0100"), "other/speclan/features/F-0200-b/F-0200-b.md": legacyFeature("F-0200") });
  const go = (...a) => JSON.parse(run([SF, "set-status", join(p, F), "review", "--by", "claude-code/x", ...a], { input: "", encoding: "utf8" }).stdout);
  assert.equal(go("--root", join(p, "other/speclan")).error, "NOT_IN_SPEC_TREE");
  assert.equal(go().ok, true);
});

test("locked spec: a spelling fix may not turn a word into its opposite", () => {
  for (const [a, b] of [["valid", "invalid"], ["include", "exclude"], ["minimum", "maximum"]]) {
    const p = project({ [F]: legacyFeature("F-0100", "released") + `\nThe ${a} value is shown.\n` });
    assert.match(reason(edit(p, F, `The ${a} value`, `The ${b} value`)), /LOCKED_CONTENT_CHANGE/, `${a} -> ${b}`);
  }
});

test("finalise-cr merge (legacy): quoted dates, CR archived, references in locked specs follow the map", () => {
  const cr = "speclan/features/F-0100-a/change-requests/CR-0001-c.md";
  for (const q of ["'", '"']) {
    const p = project({
      [F]: legacyFeature("F-0100", "released").replace(/^updated:.*$/m, `updated: ${q}2026-01-05${q}`).replace(/## Acceptance Criteria[\s\S]*$/, "") + "\n## Acceptance Criteria\n\n- [x] AC1: Lists pets\n- [x] AC3: Sorts pets\n",
      "speclan/features/F-0200-b/F-0200-b.md": legacyFeature("F-0200", "released") + "\nSee F-0100 AC3 and CR-0001 AC1.\n",
      [cr]: "---\nid: CR-0001\ntype: changeRequest\ntitle: C\nstatus: under-test\nowner: x\ncreated: \"2026-01-05\"\nupdated: \"2026-01-05\"\nparentId: F-0100\nparentType: feature\nchangeType: enhancement\n---\n\n# C\n\n## Acceptance Criteria\n\n- [~] AC1: Filters pets\n",
    });
    const map = join(p, "map.json");
    writeFileSync(map, JSON.stringify({ "F-0100": { 1: ["F-0100", 1], 2: null, 3: ["F-0100", 2] }, "CR-0001": { 1: ["F-0100", 3] } }));
    const title = readFileSync(join(p, F), "utf8").match(/^# .*$/m)[0];
    const r = finaliseWithBody(join(p, cr), `${title}\n\n## Acceptance Criteria\n\n- [x] AC1: Lists pets\n- [x] AC2: Sorts pets\n- [~] AC3: Filters pets\n`, "--outcome", "merged", "--user-instructed", "--confirm-shrink", "--criteria-map", map);
    assert.ok(r.ok, JSON.stringify(r));
    const parent = readFileSync(join(p, F), "utf8");
    assert.match(parent, /^status: under-test$/m);
    assert.match(parent, new RegExp(`^updated: ${q}\\d{4}-\\d\\d-\\d\\d${q}$`, "m"));
    assert.ok(existsSync(join(p, "speclan/features/F-0100-a/change-requests/_archived/CR-0001-c.md")));
    assert.match(readFileSync(join(p, "speclan/features/F-0200-b/F-0200-b.md"), "utf8"), /See F-0100 AC2 and F-0100 AC3\./);
  }
});

test("fan-out: both formats keep the source and refuse a plan that loses a criterion", () => {
  const p = project({ [F]: legacyFeature("F-0100", "released").replace(/## Acceptance Criteria[\s\S]*$/, "") + "\n## Acceptance Criteria\n\n- [x] AC1: Lists pets\n- [~] AC2: Sorts pets\n" });
  const o = project({});
  run([SF, "init-tree", "--root", join(o, "speclan")], { encoding: "utf8" });
  const okf = releasedFeature(join(o, "speclan"));
  for (const [dir, id, file] of [[p, "F-0100", join(p, F)], [o, okf.id, okf.path]]) {
    const text = readFileSync(file, "utf8");
    const title = text.match(/^# .*$/m)[0];
    const crit = [...text.matchAll(/^- (\[.\]) (?:AC\d+: )?(.*)$/gm)].map((m) => [m[1], m[2]]);
    const list = (cs) => cs.map(([m, t], i) => `- ${m} AC${i + 1}: ${t}`).join("\n");
    const last = crit.at(-1), keep = crit.length > 1 ? crit.slice(0, -1) : [["[ ]", "The parts work together"]];
    writeFileSync(join(dir, "s.md"), `${title}\n\nMore in {{n}}.\n\n## Acceptance Criteria\n\n${list(keep)}\n`);
    writeFileSync(join(dir, "n.md"), `# Sorting\n\nPart of {{source}}.\n\n## Acceptance Criteria\n\n${list([last])}\n`);
    const plan = { source: id, sourceBody: "s.md", specs: [{ key: "n", type: "requirement", parent: "source", title: "Sorting", body: "n.md" }], criteria: {} };
    const go = () => { writeFileSync(join(dir, "plan.json"), JSON.stringify(plan)); return JSON.parse(run([SF, "fan-out", "--plan", join(dir, "plan.json"), "--by", "claude-code/claude-opus-5-6", "--user-instructed", "--root", join(dir, "speclan")], { encoding: "utf8", input: "" }).stdout); };
    assert.equal(go().error, "CRITERIA_INVALID");
    assert.equal(readFileSync(file, "utf8"), text, "a refusal writes nothing");
    crit.forEach((_, i) => { plan.criteria[i + 1] = i === crit.length - 1 ? { to: "n", as: 1 } : { to: "source", as: i + 1 }; });
    const r = go();
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.data.map[id][crit.length], [r.data.ids.n, 1]);
    assert.match(readFileSync(file, "utf8"), /status: released/);
    assert.equal(checkJson(join(dir, "speclan")).summary.errors, 0);
  }
});
