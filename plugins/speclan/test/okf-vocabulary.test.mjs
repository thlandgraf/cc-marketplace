// Pins the plugin's OKF vocabulary to the SPECLAN product's definitions.
// Run: node --test plugins/speclan/test/okf-vocabulary.test.mjs
//
// test/fixtures/okf-vocabulary.json holds the values taken from the product.
// Change it only when the product changes, together with scripts/lib/okf-vocabulary.mjs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as V from "../scripts/lib/okf-vocabulary.mjs";

const PRODUCT = JSON.parse(readFileSync(new URL("./fixtures/okf-vocabulary.json", import.meta.url), "utf8"));

test("OKF_KEY_TABLE equals the product's table, row for row", () => {
  assert.equal(PRODUCT.keyTable.length, 18);
  assert.deepEqual(V.OKF_KEY_TABLE.map((r) => [...r]), PRODUCT.keyTable);
});

test("OKF_TYPE_NAMES equals the product's prose names", () => {
  assert.deepEqual({ ...V.OKF_TYPE_NAMES }, PRODUCT.typeNames);
});

test("deriveOkfStatus equals the product for every status and kind", () => {
  assert.equal(Object.keys(PRODUCT.derivedStatus.entity).length, 7);
  for (const s of V.LIFECYCLE_STATUSES) {
    for (const kind of ["entity", "change-request"]) {
      assert.equal(V.deriveOkfStatus(s, kind), PRODUCT.derivedStatus[kind][s], `${kind} ${s}`);
    }
  }
});

test("type spellings: camel, kebab and prose resolve; anything else does not", () => {
  assert.equal(V.entityTypeKeyFromAny("Change Request"), "changeRequest");
  assert.equal(V.entityTypeKeyFromAny("change-request"), "changeRequest");
  assert.equal(V.entityTypeKeyFromAny("changeRequest"), "changeRequest");
  assert.equal(V.entityTypeKeyFromAny("Feature"), "feature");
  assert.equal(V.entityTypeKeyFromAny(" Feature"), undefined);
  assert.equal(V.entityTypeKeyFromAny("constructor"), undefined);
});
