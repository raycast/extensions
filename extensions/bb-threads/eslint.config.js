const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  ...raycastConfig,
  {
    // "bb" is the app's own name and is written lowercase, like "macOS".
    rules: { "@raycast/prefer-title-case": "off" },
  },
]);
