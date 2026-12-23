// OKF vocabulary for the speclan plugin: the legacy ↔ OKF key table, the prose
// type names and the derived-status mapping.
//
// These MUST equal the SPECLAN product's definitions. test/okf-vocabulary.test.mjs
// pins them to test/fixtures/okf-vocabulary.json, the values taken from the product.

export const OKF_KEY_PREFIX = "x-speclan-";

// [canonical (legacy) key, OKF key], in the product's order.
export const OKF_KEY_TABLE = Object.freeze([
  ["id", "x-speclan-id"],
  ["status", "x-speclan-status"],
  ["owner", "x-speclan-owner"],
  ["created", "x-speclan-created"],
  ["updated", "x-speclan-updated"],
  ["goals", "x-speclan-goals"],
  ["features", "x-speclan-features"],
  ["requirements", "x-speclan-requirements"],
  ["contributors", "x-speclan-contributors"],
  ["parentId", "x-speclan-parent-id"],
  ["parentType", "x-speclan-parent-type"],
  ["changeType", "x-speclan-change-type"],
  ["mergedAt", "x-speclan-merged-at"],
  ["mergedBy", "x-speclan-merged-by"],
  ["closedReason", "x-speclan-closed-reason"],
  ["supersededBy", "x-speclan-superseded-by"],
  ["templateFor", "x-speclan-template-for"],
  ["isSystemTemplate", "x-speclan-is-system-template"],
]);

export const CANONICAL_TO_OKF = new Map(OKF_KEY_TABLE);
export const OKF_TO_CANONICAL = new Map(OKF_KEY_TABLE.map(([c, o]) => [o, c]));

// OKF-only keys (no legacy counterpart).
export const OKF_STATUS_HISTORY_KEY = "x-speclan-status-history";

export const OKF_TYPE_NAMES = Object.freeze({
  goal: "Goal",
  feature: "Feature",
  requirement: "Requirement",
  template: "Template",
  changeRequest: "Change Request",
});

export const LIFECYCLE_STATUSES = Object.freeze([
  "draft",
  "review",
  "approved",
  "in-development",
  "under-test",
  "released",
  "deprecated",
]);

export const OKF_DERIVED_STATUSES = Object.freeze(["draft", "stable", "deprecated"]);

// D-1: the derived OKF `status` for a lifecycle status. kind: "entity" | "change-request".
export function deriveOkfStatus(status, kind = "entity") {
  if (kind === "change-request") {
    if (["draft", "review", "approved", "in-development", "under-test"].includes(status)) return "draft";
    if (status === "released" || status === "deprecated") return "deprecated";
    return undefined;
  }
  if (status === "draft" || status === "review") return "draft";
  if (["approved", "in-development", "under-test", "released"].includes(status)) return "stable";
  if (status === "deprecated") return "deprecated";
  return undefined;
}

// Every accepted spelling of a type → its key: camel (`changeRequest`), kebab
// (`change-request`) and prose (`Change Request`). Exact, case-sensitive match,
// as in the product.
const TYPE_SPELLINGS = new Map();
for (const [key, prose] of Object.entries(OKF_TYPE_NAMES)) {
  TYPE_SPELLINGS.set(key, key);
  TYPE_SPELLINGS.set(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), key);
  TYPE_SPELLINGS.set(prose, key);
}
export function entityTypeKeyFromAny(type) {
  return typeof type === "string" ? TYPE_SPELLINGS.get(type) : undefined;
}

// Unprefixed SPECLAN keys that must never appear in an OKF file (the canonical
// side of the table; `status` is excluded because OKF writes a derived `status`).
export const LEGACY_ONLY_KEYS = Object.freeze(OKF_KEY_TABLE.map(([c]) => c).filter((c) => c !== "status"));
