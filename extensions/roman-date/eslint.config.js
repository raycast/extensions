const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  ...raycastConfig,
  {
    // Interface en français : la casse « Title Case » anglaise ne s'applique pas.
    rules: { "@raycast/prefer-title-case": "off" },
  },
]);
