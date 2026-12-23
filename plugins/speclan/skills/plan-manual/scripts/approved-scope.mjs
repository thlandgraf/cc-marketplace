#!/usr/bin/env node
// Lists the approved features, requirements and change requests of a spec tree,
// or of one spec and everything below it.
// Usage: node approved-scope.mjs <speclan-dir> [F-####|R-####|CR-####]
// Prints JSON {scope, counts, featureRequirements, approved}, or
// {error: "SCOPE_NOT_FOUND", id}. Scope is decided by path: a feature or
// requirement covers its directory, a change request only itself.

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const query = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "speclan-query", "scripts", "query.mjs");
const [dir, id] = process.argv.slice(2);
if (!dir) {
  console.error("Usage: node approved-scope.mjs <speclan-dir> [F-####|R-####|CR-####]");
  process.exit(1);
}
const q = (t) => JSON.parse(execFileSync(process.execPath, [query, "--type", t, "--full", dir], { encoding: "utf8" }));
const dirOf = (e) => { const d = path.dirname(e.path); return path.basename(d) === path.basename(e.path, ".md") ? d + "/" : null; };
let inScope = () => true, scope = null;
if (id) {
  const hit = JSON.parse(execFileSync(process.execPath, [query, "--type", "all", "--filter-id", id, "--full", dir], { encoding: "utf8" })).find((e) => e.id === id && e.type !== "goal");
  if (!hit) { console.log(JSON.stringify({ error: "SCOPE_NOT_FOUND", id })); process.exit(0); }
  scope = dirOf(hit) ?? hit.path;
  inScope = (e) => (scope.endsWith("/") ? e.path.startsWith(scope) : e.path === scope);
}
const all = { features: q("feature").filter(inScope), requirements: q("requirement").filter(inScope), changeRequests: q("change-request").filter(inScope) };
const approved = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.filter((e) => e.status === "approved")]));
const counts = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { total: v.length, approved: approved[k].length }]));
const featureRequirements = approved.features.map((f) => { const d = dirOf(f); const r = d ? all.requirements.filter((e) => e.path.startsWith(d)) : []; return { id: f.id, requirements: r.length, approved: r.filter((e) => e.status === "approved").length }; });
console.log(JSON.stringify({ scope, counts, featureRequirements, approved }, null, 1));
