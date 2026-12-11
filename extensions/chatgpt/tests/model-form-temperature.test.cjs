const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { preservedTemperature, validateTemperature } = require("../src/utils/model-validation.ts");

const formSource = fs.readFileSync(path.join(__dirname, "../src/views/model/form.tsx"), "utf8");

test("submitting a model form without a temperature field keeps a valid stored value", () => {
  // SubmitForm only includes mounted controls. Temperature is not one of them.
  const submitted = {
    name: "Writer",
    option: "gpt-6-luna",
    prompt: "You are a helpful assistant.",
  };
  assert.equal(Object.hasOwn(submitted, "temperature"), false);
  assert.equal(validateTemperature(submitted.temperature), "Enter a number between 0 and 2");

  assert.equal(preservedTemperature("0.4"), "0.4");
  assert.equal(validateTemperature(preservedTemperature("0.4")), undefined);
  assert.equal(preservedTemperature(" 1.5 "), "1.5");
  assert.equal(preservedTemperature("0"), "0");
  assert.equal(preservedTemperature("2"), "2");
  assert.equal(preservedTemperature(undefined), "1");
  assert.equal(preservedTemperature(""), "1");
  assert.equal(preservedTemperature("   "), "1");
  assert.equal(preservedTemperature("9"), "1");
  assert.equal(preservedTemperature("nope"), "1");
});

test("the model form does not validate the temperature control it no longer renders", () => {
  assert.doesNotMatch(formSource, /temperature:\s*validateTemperature/);
  assert.match(formSource, /preservedTemperature\(model\?\.temperature\)/);
  assert.doesNotMatch(formSource, /<Form\.TextField[^>]*[Tt]emperature/);
});
