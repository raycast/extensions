import assert from "node:assert/strict";
import { test } from "node:test";
import { devicesMarkdown } from "../src/lib/devices.ts";

test("devicesMarkdown marks the phone and this Mac", () => {
  const md = devicesMarkdown([
    { id: 1, name: null, createdAt: null, lastSeenAt: null, isThisDevice: false },
    { id: 3, name: "Raycast (Mac)", createdAt: 1_765_000_000_000, lastSeenAt: 1_765_000_000_000, isThisDevice: true },
  ]);
  assert.match(md, /\| 📱 \(no name\) \| unknown \| unknown \|/);
  assert.match(md, /\| 💻 Raycast \(Mac\) \*\*\(this Mac\)\*\* \|/);
  assert.match(devicesMarkdown(undefined), /Loading/);
});
