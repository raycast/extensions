// Show Disk Growth, review 12-03 C-F23: the bucket menu names the buckets before the first answer.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { growthMenu } from "../src/growth-parts.ts";

test("the bucket menu shows the buckets' names before the first answer, never their keys (review 12-03 C-F23)", () => {
  const source = readFileSync(new URL("../src/mint-why.tsx", import.meta.url), "utf8");
  assert.equal(/.{0,40}title: key\b.{0,20}/.exec(source)?.[0], undefined, "a raw key as a menu title");
});

test("before the first answer the menu lists Free Disk's names, in Free Disk's order (review 12-03 C-F23)", () => {
  assert.deepEqual(
    growthMenu().map((item) => item.title),
    ["Optimizable", "Safe to clean", "Yours", "Keep"],
  );
  const answer = { buckets: [{ key: "keep" as const, title: "Keep", color: "", change: 0, grew: 0, parts: [] }] };
  assert.deepEqual(growthMenu(answer), answer.buckets);
});
