import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

async function loadHelpers(): Promise<typeof import("./pull-request-lines")> {
  return import(pathToFileURL(resolve("src/helpers/pull-request-lines.ts")).href);
}

test("maps changed lines on their own side across hunks and skips newline markers", async () => {
  const { visibleChangedLines } = await loadHelpers();
  const patch =
    "@@ -7,2 +9,3 @@\n ctx\n---counter\n+++counter\n+next\n\\ No newline at end of file\n@@ -30 +32 @@\n-x\n+y";
  assert.deepEqual(visibleChangedLines(patch), { added: "10-11, 32", removed: "8, 30" });
});

test("reports only visible lines when the tool cuts a hunk short", async () => {
  const { visibleChangedLines } = await loadHelpers();
  const patch = ["@@ -0,0 +1,500 @@", ...Array(399).fill("+line")].join("\n");
  assert.deepEqual(visibleChangedLines(patch), { added: "1-399", removed: "" });
});

test("omits ranges without visible changes", async () => {
  const { visibleChangedLines } = await loadHelpers();
  assert.equal(visibleChangedLines("--- a/example\n+++ b/example"), undefined);
  assert.equal(visibleChangedLines("@@ -2 +2 @@\n unchanged"), undefined);
});
