import assert from "node:assert/strict";
import { test } from "node:test";
import { commonServices, listTargets, parseSize, targetKey, targetTitle } from "../src/lib/targets.ts";

const { email, discord, whatsapp } = commonServices;
const services = [email, discord, whatsapp];

test("sizes can be typed with a unit or a decimal comma", () => {
  for (const [text, size] of [
    ["30", 30],
    [" 7.5 ", 7.5],
    ["7,5", 7.5],
    ["30 MB", 30],
    ["30m", 30],
  ] as const) {
    assert.equal(parseSize(text), size, text);
  }
});

test("other text and sizes the helper rejects are not sizes", () => {
  for (const text of ["", "discord", "-5", "0", "0.05", "1000001", "1e3", "30 GB", "3.", "Infinity"]) {
    assert.equal(parseSize(text), undefined, text);
  }
});

test("a saved size reads back the same", () => {
  assert.equal(parseSize(targetKey(7.5)), 7.5);
  assert.equal(parseSize(targetKey(whatsapp)), undefined);
});

test("the last used target comes first", () => {
  assert.deepEqual(listTargets(services), services);
  assert.deepEqual(listTargets(services, "", { lastUsed: "whatsapp" }), [whatsapp, email, discord]);
  assert.deepEqual(listTargets(services, "", { size: 30, lastUsed: "30" }), [30, email, discord, whatsapp]);
  assert.deepEqual(listTargets(services, "", { size: 30, lastUsed: "discord" }), [discord, 30, email, whatsapp]);
  assert.deepEqual(services, [email, discord, whatsapp], "the list passed in was reordered");
});

test("a last used service that TinyClip no longer has is ignored", () => {
  assert.deepEqual(listTargets(services, "", { lastUsed: "carrier-pigeon" }), services);
});

test("typing filters by name, and a number replaces the list", () => {
  assert.deepEqual(listTargets(services, "DISC", { size: 30, lastUsed: "whatsapp" }), [discord]);
  assert.deepEqual(listTargets(services, "30", { size: 15, lastUsed: "whatsapp" }), [30]);
  assert.deepEqual(listTargets(services, "fax"), []);
});

test("titles", () => {
  assert.equal(targetTitle(whatsapp), "WhatsApp");
  assert.equal(targetTitle(7.5), "Under 7.5 MB");
});
