import assert from "node:assert/strict";
import { test } from "node:test";
import { tagColor } from "../src/lib/voyager/tag-colors.ts";

test("maps Finder tag color codes to Raycast colors", () => {
  assert.equal(tagColor(2), "raycast-green");
  assert.equal(tagColor(6), "raycast-red");
  assert.equal(tagColor(7), "raycast-orange");
  assert.equal(tagColor(0), "raycast-secondary-text");
  assert.equal(tagColor(99), "raycast-secondary-text");
});
