// Run: node --test plugins/speclan/test/criteria-refs.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TOOL = fileURLToPath(new URL("../scripts/criteria-refs.mjs", import.meta.url));
const dirs = [];
test.after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function repo(files, { commit = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "criteria-refs-"));
  dirs.push(dir);
  const git = (...a) => assert.equal(spawnSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a]).status, 0, a.join(" "));
  git("init", "-q");
  mkdirSync(join(dir, "speclan"));
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), t);
  }
  if (commit) {
    git("add", "-A");
    git("commit", "-qm", "x", "--allow-empty");
  }
  return dir;
}
const call = (dir, ...a) => JSON.parse(spawnSync(process.execPath, [TOOL, ...a, "--root", join(dir, "speclan"), "--repo", dir], { encoding: "utf8" }).stdout);
const MAP = { "R-0110": { 1: ["R-0110", 1], 3: ["R-0110", 2], 2: null, 4: ["R-0200", 1] }, "CR-0140": { 1: ["R-0110", 3] } };
function apply(dir, ...a) {
  const m = join(dir, "speclan", "map.json");
  writeFileSync(m, JSON.stringify(MAP));
  const r = call(dir, "apply", "--map", m, ...a);
  assert.ok(r.ok, JSON.stringify(r));
  return r.data;
}
const read = (dir, p) => readFileSync(join(dir, p), "utf8");
function line(text, name = "src/a.js") {
  const d = repo({ [name]: text + "\n" });
  const r = apply(d, "--write");
  return [existsSync(join(d, name)) ? read(d, name).trimEnd() : null, r];
}

test("comments and test titles are rewritten once, from the old numbers", () => {
  assert.equal(line("// R-0110 AC3, then CR-0140 AC1")[0], "// R-0110 AC2, then R-0110 AC3");
  assert.equal(line("// R-0110 AC1/AC3")[0], "// R-0110 AC1/AC2");
  assert.equal(line("# R-0110 AC3", "src/a.py")[0], "# R-0110 AC2");
  assert.equal(line('test("R-0110 AC3: x", () => {});', "test/a.test.js")[0], 'test("R-0110 AC2: x", () => {});');
  assert.equal(line('it.each([1])("CR-0140 AC1 %s", f);', "test/a.test.js")[1].check.length, 1, "it.each titles are listed");
  assert.equal(line('@DisplayName("R-0110 AC3")', "src/test/FooTest.java")[0], '@DisplayName("R-0110 AC2")');
});

test("a number that moves to another spec takes the new ID along, the others keep theirs", () => {
  assert.equal(line("// R-0110 AC4")[0], "// R-0200 AC1");
  assert.equal(line("// R-0110 AC3, AC4")[0], "// R-0110 AC2, R-0200 AC1");
  assert.equal(line("// R-0110 AC4, AC3")[0], "// R-0200 AC1, R-0110 AC2");
  assert.equal(line("// R-0110 AC4 and more on AC9")[0], "// R-0200 AC1 and more on R-0110 AC9");
});

test("a bare number belongs to the file's only spec, otherwise it is unclear", () => {
  const [t] = line('describe("R-0110", () => {\n  it("AC3 x", f);\n  it("AC4 y", f);\n});', "test/a.test.js");
  assert.match(t, /it\("AC2 x"/);
  assert.match(t, /it\("R-0200 AC1 y"/);
  const [u, r] = line("// R-0110 and R-0999\n// AC3");
  assert.match(u, /AC3$/);
  assert.match(r.check[0].why, /unclear/);
});

test("run-time text, migrations, prose, ranges, gone and unknown numbers are only listed", () => {
  for (const [text, name, why] of [
    ['throw new Error("R-0110 AC3");', "src/a.js", /run time/],
    ['log("// R-0110 AC3");', "src/a.js", /run time/],
    ['expect(x).toBe("R-0110 AC3");', "test/a.test.js", /run time/],
    ["-- R-0110 AC3", "db/migrations/1.sql", /migration/],
    ["See R-0110 AC3.", "docs/a.md", /prose/],
    ["// R-0110 AC1-AC3", "src/a.js", /range/],
    ["// R-0110 AC2", "src/a.js", /gone/],
    ["// R-0110 AC77", "src/a.js", /not in the map/],
    ["// R-0110 says in AC3", "src/a.js", /other words/],
  ]) {
    const [t, r] = line(text, name);
    assert.equal(t, text, text);
    assert.ok(r.check.some((c) => why.test(c.why)), `${text}: ${JSON.stringify(r.check)}`);
  }
});

test("--include and --skip decide single places; an unknown place is refused", () => {
  const d = repo({ "src/a.js": 'log("R-0110 AC3");\n// R-0110 AC3\n' });
  const r = apply(d, "--write", "--include", "src/a.js:1", "--skip", "src/a.js:2");
  assert.equal(r.changed.length, 1);
  assert.equal(read(d, "src/a.js"), 'log("R-0110 AC2");\n// R-0110 AC3\n');
  assert.equal(call(d, "apply", "--map", join(d, "speclan/map.json"), "--include", "src/a.js:9").error, "UNKNOWN_PLACE");
});

test("test files are renamed when they cite one new spec, and mentions of the old name are listed", () => {
  const d = repo({ "test/range.cr0140.test.js": 'test("CR-0140 AC1", f);\n', "package.json": '{"x":"test/range.cr0140.test.js"}\n', "test/both.r0110.test.js": 'test("R-0110 AC3", f);\ntest("R-0110 AC4", f);\n' });
  const r = apply(d, "--write");
  assert.equal(read(d, "test/range.r0110.test.js"), 'test("R-0110 AC3", f);\n');
  assert.deepEqual(r.renamed[0].mentionedIn, ["package.json"]);
  assert.ok(existsSync(join(d, "test/both.r0110.test.js")), "cites two specs");
});

test("without --write nothing changes; uncommitted files are named; the spec tree and ignored files are left alone", () => {
  const d = repo({ "src/a.js": "// R-0110 AC3\n", "speclan/x.md": "R-0110 AC3\n", ".gitignore": "out/\n", "out/b.js": "// R-0110 AC3\n" });
  writeFileSync(join(d, "src/a.js"), "// R-0110 AC3\n// mine\n");
  const r = apply(d);
  assert.equal(r.written, false);
  assert.deepEqual(r.uncommittedBefore, ["src/a.js"]);
  assert.equal(read(d, "src/a.js"), "// R-0110 AC3\n// mine\n");
  assert.deepEqual(apply(d, "--write").changed.map((c) => c.at), ["src/a.js:1"]);
  assert.equal(read(d, "speclan/x.md"), "R-0110 AC3\n");
  assert.equal(read(d, "out/b.js"), "// R-0110 AC3\n");
});

test("line ends stay as they are; find counts per ID", () => {
  const d = repo({ "src/a.js": "// R-0110 AC3\r\nx();\r\n// CR-0140 AC1\r\n" });
  const f = call(d, "find", "--ids", "R-0110,CR-0140,R-0999").data;
  assert.deepEqual(f.perId, { "R-0110": 1, "CR-0140": 1, "R-0999": 0 });
  assert.equal(f.cited, true);
  apply(d, "--write");
  assert.equal(read(d, "src/a.js"), "// R-0110 AC2\r\nx();\r\n// R-0110 AC3\r\n");
  assert.equal(call(d, "find", "--ids", "G-100").error, "INVALID_ARGUMENT");
});
