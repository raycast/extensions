import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveModel, modelOptions } from "../src/lib/models";

const M = (id: string) => ({ id, name: id });

test("resolveModel priority: selected > preference > first fetched", () => {
  assert.equal(resolveModel("picked", "pref", [M("a")]), "picked");
  assert.equal(resolveModel("", "pref", [M("a")]), "pref");
  assert.equal(resolveModel(undefined, undefined, [M("a"), M("b")]), "a");
  assert.equal(resolveModel("   ", "  ", []), "");
});

test("modelOptions appends manual effective model with marker", () => {
  const opts = modelOptions([M("a"), M("b")], "manual");
  assert.deepEqual(
    opts.map((o) => o.id),
    ["a", "b", "manual"],
  );
  assert.match(opts[2].name, /手动配置/);
});

test("modelOptions de-dupes when effective is already listed", () => {
  const opts = modelOptions([M("a"), M("b")], "a");
  assert.deepEqual(
    opts.map((o) => o.id),
    ["a", "b"],
  );
});
