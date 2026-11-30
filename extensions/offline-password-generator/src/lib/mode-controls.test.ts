import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultConfig, toDraft } from "./defaults";
import {
  selectionAfterModeChange,
  selectPasswordType,
  showsAdvancedSettings,
  showsCustomSymbols,
  visibleSettingIds,
} from "./mode-controls";

test("advanced settings are visible only in random mode", () => {
  const random = visibleSettingIds("random");
  const memorable = visibleSettingIds("memorable");
  const pin = visibleSettingIds("pin");

  assert.equal(random.includes("advanced"), true);
  assert.equal(random.includes("symbols"), true);
  assert.equal(random.includes("separator"), false);
  assert.equal(memorable.includes("advanced"), false);
  assert.equal(memorable.includes("uppercase"), false);
  assert.equal(memorable.includes("separator"), true);
  assert.equal(pin.includes("advanced"), false);
  assert.equal(pin.includes("capitalize"), false);
  assert.deepEqual(pin, ["password", "type", "profile", "size"]);

  assert.equal(showsAdvancedSettings("random"), true);
  assert.equal(showsAdvancedSettings("memorable"), false);
  assert.equal(showsAdvancedSettings("pin"), false);
});

test("custom symbols are available only while random symbols are enabled", () => {
  assert.equal(showsCustomSymbols("random", true), true);
  assert.equal(showsCustomSymbols("random", false), false);
  assert.equal(showsCustomSymbols("memorable", true), false);
  assert.equal(showsCustomSymbols("pin", true), false);
});

test("switching modes keeps the hidden random settings and moves selection onto a visible row", () => {
  const draft = toDraft(createDefaultConfig());
  draft.random.symbols = false;
  draft.random.customSymbols = "@@@";
  draft.random.excludedCharacters = "a0";
  draft.random.excludeAmbiguous = true;
  draft.memorable.wordCount = "8";
  draft.pin.length = "12";

  const memorable = selectPasswordType(draft, "memorable");
  const pin = selectPasswordType(memorable, "pin");
  const random = selectPasswordType(pin, "random");

  assert.equal(draft.type, "random");
  assert.equal(memorable.random, draft.random);
  assert.equal(pin.memorable, draft.memorable);
  assert.equal(random.random.customSymbols, "@@@");
  assert.equal(random.random.excludedCharacters, "a0");
  assert.equal(random.random.excludeAmbiguous, true);
  assert.equal(random.random.symbols, false);
  assert.equal(random.memorable.wordCount, "8");
  assert.equal(random.pin.length, "12");
  assert.equal(selectPasswordType(random, "random"), random);

  assert.equal(selectionAfterModeChange("advanced", "memorable"), "type");
  assert.equal(selectionAfterModeChange("uppercase", "pin"), "type");
  assert.equal(selectionAfterModeChange("separator", "random"), "type");
  assert.equal(selectionAfterModeChange("size", "pin"), "size");
  assert.equal(selectionAfterModeChange("advanced", "random"), "advanced");
});
