import test from "node:test";
import assert from "node:assert/strict";
import { canonicalize, hashExcluding, sha256Hex } from "./hash";

test("canonicalize produces identical output regardless of key order", () => {
  const a = canonicalize({ b: 1, a: 2 });
  const b = canonicalize({ a: 2, b: 1 });
  assert.equal(a, b);
});

test("sha256Hex is deterministic", () => {
  assert.equal(sha256Hex("hello"), sha256Hex("hello"));
  assert.notEqual(sha256Hex("hello"), sha256Hex("world"));
});

test("hashExcluding ignores the excluded key but detects other changes", () => {
  const base = { tenantId: "t1", candidateIds: ["BP-CA200"], planHash: "placeholder" };
  const hash1 = hashExcluding(base, ["planHash"]);
  const hash2 = hashExcluding({ ...base, planHash: "different-placeholder" }, ["planHash"]);
  assert.equal(hash1, hash2);

  const hash3 = hashExcluding({ ...base, candidateIds: ["BP-CA200", "BP-CA002"] }, ["planHash"]);
  assert.notEqual(hash1, hash3);
});
