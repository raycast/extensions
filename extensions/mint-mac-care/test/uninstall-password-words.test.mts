import assert from "node:assert/strict";
import test from "node:test";
import { evaluate, valueAfter, viewSource } from "./source-expression.mts";

// VM walk 2 12-03 W2-D2: "Uninstall Rectangle in Mint?" said "1 item needs your Mac password. Open Mint to remove
// them." (`evidence/walk/R4-f/alert.txt`). The sentence is Yukun's of 2026-11-13 ("%d items need your Mac password.
// Open Mint to remove them."); with one item, "it". The question's own expression is read from mint-uninstall.tsx.

const uninstall = viewSource("mint-uninstall.tsx");
const message = valueAfter(uninstall, "title: `Uninstall ${app.name} in Mint?`", "message:", /,\s*\n/);
const said = (needPassword: number) => evaluate<string>(message, { needPassword });

test("W2-D2: one item that needs the password is 'it'", () => {
  assert.equal(said(1), "1 item needs your Mac password. Open Mint to remove it.");
});

test("W2-D2: several stay Yukun's words of 2026-11-13", () => {
  assert.equal(said(2), "2 items need your Mac password. Open Mint to remove them.");
  assert.equal(said(7), "7 items need your Mac password. Open Mint to remove them.");
});
