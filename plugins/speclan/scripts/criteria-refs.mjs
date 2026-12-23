#!/usr/bin/env node
// Finds, and on request rewrites, references to acceptance criteria outside the
// spec tree: `R-1234 AC3` in code comments, test titles and test file names.
// Used by the merge-cr and fan-out skills.
//
//   node criteria-refs.mjs find --ids R-1234,CR-0042 --root <spec root> [--repo <dir>]
//   node criteria-refs.mjs apply --map <map.json> --root <spec root> [--repo <dir>]
//                          [--include <file:line,…>] [--skip <file:line,…>] [--write]
//
// map.json: {"R-1234": {"3": ["R-1234", 2]}, "CR-0042": {"1": ["R-1234", 3]}}
//   old ID → old number → [new ID, new number]; null = the criterion is gone.
//
// Every number is translated once, from the text as it was, so AC3 → AC2 is not
// caught again by AC2 → AC1. Without --write nothing changes. A reference is only
// rewritten when it stands in a comment or in a test title; anything else (text the
// program uses at run time, database migrations, prose, unclear numbers) is listed
// under `check` and changes only when named with --include.
//
// Output: one JSON line. Zero dependencies, Node 20 or later.

import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

const out = (o, code = 0) => {
  process.stdout.write(JSON.stringify(o) + "\n");
  process.exitCode = code;
};
class Refusal extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const ID = /\b(?:CR|F|R)-\d{4}\b/g;
const MAX_BYTES = 2_000_000;

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const o = { command, write: false };
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--write") o.write = true;
    else if (["--ids", "--root", "--repo", "--map", "--include", "--skip"].includes(rest[i]) && rest[i + 1] !== undefined) o[rest[i].slice(2)] = rest[++i];
    else throw new Refusal("INVALID_ARGUMENT", `unknown or incomplete option ${rest[i]}`);
  }
  return o;
}

const git = (repo, args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });

function repoOf(o) {
  try {
    return realpathSync(git(resolve(o.repo ?? "."), ["rev-parse", "--show-toplevel"]).trim());
  } catch {
    throw new Refusal("NOT_A_REPO", "the code must be in a git repository: it tells which files belong to the project and what changed");
  }
}

// Tracked and new files, without ignored ones, links, big or binary files and the spec tree.
function filesOf(repo, root) {
  const spec = realpathSync(resolve(root));
  const names = git(repo, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0").filter(Boolean);
  const files = [];
  for (const rel of new Set(names)) {
    const abs = join(repo, rel);
    if (abs === spec || abs.startsWith(spec + sep) || !existsSync(abs)) continue;
    const st = lstatSync(abs);
    if (!st.isFile() || st.size > MAX_BYTES) continue;
    const buf = readFileSync(abs);
    if (buf.includes(0)) continue;
    const text = buf.toString("utf8");
    if (!Buffer.from(text, "utf8").equals(buf)) continue; // not UTF-8: never rewrite it
    files.push({ rel, abs, text });
  }
  return files;
}

const isTestFile = (rel) => /(^|\/)(tests?|__tests__|specs?|e2e)\//i.test(rel) || /(^|[._-])(test|tests|spec|e2e)([._-]|$)/i.test(basename(rel)) || /(Test|Tests|Spec|IT)\.\w+$/.test(basename(rel));
const isMigration = (rel) => /(^|\/)migrations?\//i.test(rel);
const isProse = (rel) => /\.(md|mdx|markdown|rst|adoc|txt)$/i.test(rel);
const HASH_COMMENT = /\.(py|rb|sh|bash|zsh|ya?ml|toml|r|pl|ex|exs|tf|cfg|ini|properties)$|(^|\/)(Makefile|Dockerfile)$/i;
const DASH_COMMENT = /\.(sql|lua|hs|elm|ada)$/i;
const TITLE = /(^|[^\w.])(?:describe|context|suite|it|test|specify|scenario|feature|Describe|It|Context|When)(?:\.\w+)*\s*\(\s*$|@DisplayName\s*\(\s*$|\bt\.Run\s*\(\s*$|^\s*(?:Scenario|Feature|Rule|Example)(?: Outline)?:|^\s*(?:describe|context|it|test|specify|scenario|feature)\s+$/;

// Per line: the ranges that are comments, and where each string starts. Block
// comments carry over lines. It knows quotes, so "// in a string" is no comment.
function lineContexts(rel, text) {
  const hash = HASH_COMMENT.test(rel);
  const dash = DASH_COMMENT.test(rel);
  const slash = !hash && !dash;
  const lines = text.split("\n");
  const res = [];
  let block = null; // closing mark of an open block comment
  let tick = false; // inside a template string that spans lines
  for (const line of lines) {
    const kind = new Array(line.length).fill("code");
    const strings = [];
    let i = 0;
    let quote = tick ? "`" : null;
    let start = 0;
    while (i < line.length) {
      if (block) {
        const e = line.indexOf(block, i);
        const end = e < 0 ? line.length : e + block.length;
        kind.fill("comment", i, end);
        i = end;
        if (e >= 0) block = null;
        continue;
      }
      if (quote) {
        kind[i] = "string";
        if (line[i] === "\\") {
          if (i + 1 < line.length) kind[i + 1] = "string";
          i += 2;
          continue;
        }
        if (line[i] === quote) {
          strings.push([start, i]);
          quote = null;
        }
        i++;
        continue;
      }
      const two = line.slice(i, i + 2);
      if ((slash && two === "//") || (hash && line[i] === "#" && (i === 0 || /\s/.test(line[i - 1]))) || (dash && two === "--")) {
        kind.fill("comment", i);
        break;
      }
      const open = !hash && two === "/*" ? "*/" : line.startsWith("<!--", i) ? "-->" : null;
      if (open) {
        block = open;
        kind.fill("comment", i, Math.min(line.length, i + open.length));
        i += 2;
        continue;
      }
      if (line[i] === '"' || line[i] === "'" || (slash && line[i] === "`")) {
        // An apostrophe inside a word (don't) opens nothing.
        if (line[i] === "'" && i > 0 && /\w/.test(line[i - 1]) && /\w/.test(line[i + 1] ?? "")) {
          i++;
          continue;
        }
        quote = line[i];
        start = i;
        kind[i] = "string";
      }
      i++;
    }
    if (quote) strings.push([start, line.length]);
    tick = quote === "`";
    res.push({ kind, strings });
  }
  return res;
}

function contextAt(file, ctx, line, col) {
  if (isMigration(file.rel)) return "migration";
  if (isProse(file.rel)) return "prose";
  if (ctx.kind[col] === "comment") return "comment";
  if (isTestFile(file.rel)) {
    const s = ctx.strings.find(([a, b]) => col >= a && col <= b);
    if (TITLE.test(line.slice(0, s ? s[0] : col))) return "test-title";
  }
  return ctx.kind[col] === "string" ? "string" : "code";
}

// All criterion references of the wanted IDs in one file. A number belongs to the
// nearest ID before it on the line; a number without one on its line belongs to the
// file's only ID (`inherited`), or is unclear.
function refsIn(file, ids) {
  if (![...ids].some((id) => file.text.includes(id))) return [];
  const idsInFile = new Set(file.text.match(ID) ?? []);
  const only = idsInFile.size === 1 ? [...idsInFile][0] : null;
  const ctxs = lineContexts(file.rel, file.text);
  const refs = [];
  file.text.split("\n").forEach((line, n) => {
    const idsHere = [...line.matchAll(ID)].map((m) => ({ id: m[0], at: m.index, end: m.index + m[0].length }));
    let last = null; // the last number that belongs directly to an ID
    for (const m of line.matchAll(/\bAC\s?(\d+)\b/g)) {
      const before = idsHere.filter((x) => x.end <= m.index).at(-1);
      const own = before?.id ?? only;
      if (own ? !ids.has(own) : !idsHere.length && ![...idsInFile].some((i) => ids.has(i))) continue;
      const gap = before ? line.slice(before.end, m.index) : "";
      const near = before && (/^[\s:/#(,-]*$/.test(gap) || (last?.at === before.at && /^\s*(?:[,/&+]|and|or|und|oder)\s*$/.test(line.slice(last.end, m.index))));
      const range = /^\s*(?:-|–|to|bis|\.\.\.?)\s*(?:AC\s?)?\d+/.test(line.slice(m.index + m[0].length)) || /\d\s*(?:-|–|to|bis|\.\.\.?)\s*$/.test(line.slice(0, m.index));
      const ref = {
        file: file.rel,
        line: n + 1,
        col: m.index,
        length: m[0].length,
        id: own,
        ownerAt: before ? before.at : null,
        ac: Number(m[1]),
        how: !own ? "unclear" : range ? "range" : near ? "direct" : before ? "far" : "inherited",
        context: contextAt(file, ctxs[n], line, m.index),
        text: line.trim().slice(0, 160),
      };
      if (near) last = { at: before.at, end: m.index + m[0].length };
      refs.push(ref);
    }
  });
  return refs;
}

const nameToken = (id) => new RegExp(`(?<![A-Za-z0-9])${id.split("-")[0]}[-_]?${id.split("-")[1]}(?![0-9])`, "i");

function dirtySet(repo) {
  const parts = git(repo, ["status", "--porcelain", "-z", "--untracked-files=all"]).split("\0");
  const set = new Set();
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    set.add(parts[i].slice(3));
    if (/^[RC]/.test(parts[i])) i++;
  }
  return set;
}

function find(o) {
  if (!o.ids || !o.root) throw new Refusal("MISSING_ARGUMENT", "find needs --ids and --root");
  const ids = new Set(o.ids.split(",").map((s) => s.trim()).filter(Boolean));
  for (const id of ids) if (!/^(?:CR|F|R)-\d{4}$/.test(id)) throw new Refusal("INVALID_ARGUMENT", `${id} is not a feature, requirement or Change Request ID`);
  const repo = repoOf(o);
  const files = filesOf(repo, o.root);
  const refs = files.flatMap((f) => refsIn(f, ids));
  const mentions = files.filter((f) => [...ids].some((id) => f.text.includes(id) || nameToken(id).test(basename(f.rel)) || nameToken(id).test(f.text))).map((f) => f.rel);
  const perId = Object.fromEntries([...ids].map((id) => [id, refs.filter((r) => r.id === id).length]));
  return { repo, cited: refs.length > 0, references: refs.length, perId, files: mentions, refs: refs.map(({ col, length, ownerAt, ...r }) => r) };
}

function readMap(path) {
  let map;
  try {
    map = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Refusal("INVALID_MAP", `${path}: ${e.message}`);
  }
  const bad = (m) => {
    throw new Refusal("INVALID_MAP", m);
  };
  if (!map || typeof map !== "object" || Array.isArray(map)) bad("the map must be an object");
  for (const [id, m] of Object.entries(map)) {
    if (!/^(?:CR|F|R)-\d{4}$/.test(id) || !m || typeof m !== "object") bad(`bad entry ${id}`);
    for (const [n, t] of Object.entries(m)) {
      const ok = t === null || (Array.isArray(t) && t.length === 2 && /^(?:F|R)-\d{4}$/.test(t[0]) && Number.isInteger(t[1]) && t[1] > 0);
      if (!/^[1-9]\d*$/.test(n) || !ok) bad(`bad entry ${id} AC${n}`);
    }
  }
  return map;
}

function apply(o) {
  if (!o.map || !o.root) throw new Refusal("MISSING_ARGUMENT", "apply needs --map and --root");
  const map = readMap(o.map);
  const ids = new Set(Object.keys(map));
  const places = (s) => new Set((s ?? "").split(",").map((x) => x.trim()).filter(Boolean));
  const include = places(o.include);
  const skip = places(o.skip);
  const repo = repoOf(o);
  const dirty = dirtySet(repo);
  const files = filesOf(repo, o.root);
  const changed = [];
  const check = [];
  const plans = [];
  const seen = new Set();
  for (const f of files) {
    const lines = f.text.split("\n");
    const edits = [];
    const targets = new Map();
    for (const r of refsIn(f, ids)) {
      const at = `${r.file}:${r.line}`;
      seen.add(at);
      const say = (why, proposal) => check.push({ at, id: r.id, ac: r.ac, context: r.context, why, ...(proposal ? { proposal } : {}), text: r.text });
      if (skip.has(at)) continue;
      if (!r.id) {
        say("several specs in this file, unclear which one is meant");
        continue;
      }
      const t = map[r.id]?.[r.ac];
      if (t === undefined) {
        say("this number is not in the map: it may have been outdated before");
        continue;
      }
      if (t === null) {
        say("the criterion is gone: point it to the one that replaced it, or remove it");
        continue;
      }
      targets.set(t[0], (targets.get(t[0]) ?? 0) + 1);
      if (t[0] === r.id && t[1] === r.ac) continue;
      const label = `${t[0]} AC${t[1]}`;
      if (r.how === "range") {
        say("part of a range: rewrite the whole range by hand", label);
        continue;
      }
      const safe = r.context === "comment" || r.context === "test-title";
      if (!include.has(at)) {
        if (!safe) {
          say({ migration: "a database migration: never change one that was applied", prose: "prose: check the sentence", string: "text the program may use at run time", code: "neither a comment nor a test title" }[r.context], label);
          continue;
        }
        if (r.how === "far") {
          say("other words stand between the ID and the number", label);
          continue;
        }
      }
      edits.push({ r, t, at });
    }
    if (edits.length) {
      const chosen = new Map(edits.map((e) => [`${e.r.line}:${e.r.col}`, e.t]));
      const all = refsIn(f, ids);
      for (const n of new Set(edits.map((e) => e.r.line))) {
        // Left to right: a reader gives a number to the last ID before it, so an ID is
        // written wherever it differs from the one in force. Numbers that stay do too.
        const ops = [];
        const groups = new Map();
        for (const r of all.filter((x) => x.line === n && x.id)) groups.set(r.ownerAt, [...(groups.get(r.ownerAt) ?? []), r]);
        for (const [ownerAt, members] of groups) {
          let inForce = members[0].id;
          members.forEach((r, i) => {
            const [id, ac] = chosen.get(`${n}:${r.col}`) ?? [r.id, r.ac];
            const swapId = i === 0 && r.how === "direct" && id !== inForce;
            if (swapId) ops.push([ownerAt, r.id.length, id]);
            const prefix = !swapId && id !== inForce ? `${id} ` : "";
            if (prefix || ac !== r.ac) ops.push([r.col, r.length, `${prefix}AC${ac}`]);
            inForce = id;
          });
        }
        ops.sort((x, y) => y[0] - x[0]);
        let line = lines[n - 1];
        for (const [at, len, text] of ops) line = line.slice(0, at) + text + line.slice(at + len);
        changed.push({ at: `${f.rel}:${n}`, before: lines[n - 1].trim().slice(0, 160), after: line.trim().slice(0, 160) });
        lines[n - 1] = line;
      }
    }
    let to = null;
    const nameId = isTestFile(f.rel) ? [...ids].find((id) => nameToken(id).test(basename(f.rel))) : null;
    if (nameId && targets.size === 1 && [...targets.keys()][0] !== nameId) {
      const target = [...targets.keys()][0];
      to = join(dirname(f.rel), basename(f.rel).replace(nameToken(nameId), (m) => {
        const s = `${target.split("-")[0]}${m.match(/[-_]/)?.[0] ?? ""}${target.split("-")[1]}`;
        return /^[a-z]/.test(m) ? s.toLowerCase() : s;
      }));
      if (existsSync(join(repo, to))) {
        check.push({ at: f.rel, id: nameId, context: "file-name", why: `not renamed: ${to} exists already` });
        to = null;
      }
    } else if (nameId && targets.size > 1) {
      check.push({ at: f.rel, id: nameId, context: "file-name", why: `not renamed: it cites ${[...targets.keys()].join(", ")}` });
    }
    if (edits.length || to) plans.push({ f, text: lines.join("\n"), to, edited: edits.length > 0 });
  }
  const unknown = [...include, ...skip].filter((x) => !seen.has(x));
  if (unknown.length) throw new Refusal("UNKNOWN_PLACE", `no reference at ${unknown.join(", ")}`);
  const renamed = plans.filter((p) => p.to).map((p) => {
    const name = basename(p.f.rel);
    const stem = name.replace(/\.[^.]+$/, "");
    return { from: p.f.rel, to: p.to, mentionedIn: files.filter((x) => x !== p.f && (x.text.includes(name) || x.text.includes(`/${stem}`))).map((x) => x.rel) };
  });
  const result = { repo, written: false, changed, renamed, check, uncommittedBefore: plans.map((p) => p.f.rel).filter((r) => dirty.has(r)) };
  if (!o.write) return result;
  const done = [];
  try {
    for (const p of plans) {
      if (readFileSync(p.f.abs, "utf8") !== p.f.text) throw new Error(`${p.f.rel} changed in the meantime`);
      if (p.edited) writeFileSync(p.f.abs, p.text);
      if (p.to) renameSync(p.f.abs, join(repo, p.to));
      done.push(p.f.rel);
    }
  } catch (e) {
    const err = new Refusal("PARTIAL_WRITE", e.message);
    err.context = { done };
    throw err;
  }
  return { ...result, written: true };
}

try {
  const o = parseArgs(process.argv.slice(2));
  if (o.command !== "find" && o.command !== "apply") throw new Refusal("INVALID_ARGUMENT", "use find or apply");
  if (o.root && !existsSync(o.root)) throw new Refusal("ROOT_NOT_FOUND", `${relative(process.cwd(), resolve(o.root))} does not exist`);
  out({ ok: true, data: o.command === "find" ? find(o) : apply(o) });
} catch (e) {
  out({ ok: false, error: e.code && e instanceof Refusal ? e.code : "INTERNAL", message: e.message, ...(e.context ? { context: e.context } : {}) }, 1);
}
