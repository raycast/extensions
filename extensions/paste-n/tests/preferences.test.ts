import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FAILURE_MESSAGES, ITEM_SEPARATOR, ORDER_TITLES, PASTE_ORDER } from "../src/constants.ts";
import { getOrders } from "../src/helpers.ts";
import { decodeSeparator, parsePasteOrder, pasteOrderOptions } from "../src/index.ts";

function getManifestPreference(name: string) {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const preference = manifest.preferences.find(
    (entry: { name: string }) => entry.name === name,
  );
  assert.ok(preference);
  return preference;
}

test("separator preference is optional text with no implicit separator", () => {
  const preference = getManifestPreference("itemSeparator");
  assert.equal(preference.type, "textfield");
  assert.equal(preference.required, false);
  assert.equal(preference.default, undefined);
  assert.equal(ITEM_SEPARATOR, "");
});

test("separator decoding preserves whitespace and supports explicit newline and backslash", () => {
  assert.equal(decodeSeparator(undefined), ITEM_SEPARATOR);
  assert.equal(decodeSeparator(null), ITEM_SEPARATOR);
  assert.equal(decodeSeparator(42), ITEM_SEPARATOR);
  assert.equal(decodeSeparator(""), "");
  assert.equal(decodeSeparator(" "), " ");
  assert.equal(decodeSeparator(" , "), " , ");
  assert.equal(decodeSeparator("\\n"), "\n");
  assert.equal(decodeSeparator("\\n\\n"), "\n\n");
  assert.equal(decodeSeparator("\\\\n"), "\\n");
  assert.equal(decodeSeparator("\\\\"), "\\");
  assert.equal(decodeSeparator("\\t"), "\\t");
});

test("shared policy constants reject runtime mutation", () => {
  assert.equal(Reflect.set(PASTE_ORDER, "NEWEST_FIRST", "invalid"), false);
  assert.equal(Reflect.set(ORDER_TITLES, "newest-first", "Invalid"), false);
  assert.equal(Reflect.set(FAILURE_MESSAGES, "invalid-count", "Invalid"), false);
  assert.equal(parsePasteOrder("newest-first"), "newest-first");
  assert.equal(ORDER_TITLES["newest-first"], "Newest First");
  assert.equal(FAILURE_MESSAGES["invalid-count"], "Select a supported number of items.");
});

test("valid preferences preserve the explicit choice", () => {
  assert.equal(parsePasteOrder("newest-first"), "newest-first");
  assert.equal(parsePasteOrder("oldest-first"), "oldest-first");
});

test("invalid preferences do not silently select an order", () => {
  for (const value of [undefined, null, "", "invalid"]) {
    assert.equal(parsePasteOrder(value), undefined);
  }
});

test("manifest default is a supported choice and appears first", () => {
  const preference = getManifestPreference("pasteOrder");
  assert.equal(preference.type, "dropdown");

  const defaultOrder = parsePasteOrder(preference.default);
  assert.ok(defaultOrder);
  const options = pasteOrderOptions(defaultOrder);
  assert.deepEqual(
    preference.data.map((entry: { value: string }) => entry.value).sort(),
    [...getOrders()].sort(),
  );
  assert.equal(options[0].value, defaultOrder);
  assert.ok(options[0].title.endsWith(" (Default)"));
});

test("the configured default is first and is the only option marked Default", () => {
  assert.deepEqual(pasteOrderOptions("newest-first"), [
    { value: "newest-first", title: "Newest First (Default)" },
    { value: "oldest-first", title: "Oldest First" },
  ]);
  assert.deepEqual(pasteOrderOptions("oldest-first"), [
    { value: "oldest-first", title: "Oldest First (Default)" },
    { value: "newest-first", title: "Newest First" },
  ]);
});

test("settings and command use the same order labels", () => {
  const preference = getManifestPreference("pasteOrder");
  for (const option of pasteOrderOptions("newest-first")) {
    const setting = preference.data.find((entry: { value: string }) => entry.value === option.value);
    assert.ok(setting);
    assert.equal(setting.title, option.title.replace(/ \(Default\)$/, ""));
  }
});
