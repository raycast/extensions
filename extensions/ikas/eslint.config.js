const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  ...raycastConfig,
  {
    // The interface is Turkish. The rule's English title casing breaks words such as
    // "Özel" into "ÖZel" and lowercases verbs such as "Aç", so titles are cased by hand.
    rules: { "@raycast/prefer-title-case": "off" },
  },
]);
