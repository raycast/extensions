import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

test("every list that waits on Mint's first answer draws a row that says so", () => {
  // The list was blank until Mint answered (Yukun's recording, 2026-11-12): each now draws AskingMintRow.
  for (const name of [
    "mint-history.tsx",
    "mint-status.tsx",
    "mint-uninstall.tsx",
    "mint-memory.tsx",
    "mint-conversations.tsx",
    "mint-organize.tsx",
    // Show Disk Growth's first opening (review 12-03 C-F15).
    "mint-why.tsx",
  ]) {
    const source = readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
    assert.match(source, /<AskingMintRow\b/, name);
  }
});

// Yukun, 2026-11-13, "Remove everywhere": no command says "Mint works in the background…" while it waits.
test("no wait says Mint works in the background", () => {
  for (const name of readdirSync(new URL("../src/", import.meta.url), { recursive: true }).map(String)) {
    if (!/\.tsx?$/.test(name)) continue;
    const source = readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /works in the background|doesn't need to be open|BACKGROUND_LINE/, name);
  }
});
