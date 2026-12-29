import { strict as assert } from "node:assert";
import { test } from "node:test";
import { addTag, filterTags, findTag, toggleTag } from "../src/tags";

test("findTag matches case-insensitively and ignores blanks", () => {
  assert.equal(findTag(["Karabiner", "apps"], " karabiner "), "Karabiner");
  assert.equal(findTag(["Karabiner"], " "), undefined);
  assert.equal(findTag(["Karabiner"], "other"), undefined);
});

test("toggleTag adds new tags and removes existing ones", () => {
  assert.deepEqual(toggleTag(["apps"], "karabiner"), ["apps", "karabiner"]);
  assert.deepEqual(toggleTag(["apps", "karabiner"], "KARABINER"), ["apps"]);
  assert.deepEqual(toggleTag(["apps"], "  "), ["apps"]);
});

test("addTag deduplicates case-insensitively", () => {
  assert.deepEqual(addTag(["apps"], "karabiner"), ["apps", "karabiner"]);
  assert.deepEqual(addTag(["apps", "Karabiner"], "karabiner"), ["apps", "Karabiner"]);
});

test("filterTags returns sorted unique matches", () => {
  assert.deepEqual(filterTags(["apps", "Karabiner", "karabiner", "nav"], "kar"), ["Karabiner"]);
  assert.deepEqual(filterTags(["apps", "Karabiner", "karabiner", "nav"], ""), ["apps", "Karabiner", "nav"]);
});
