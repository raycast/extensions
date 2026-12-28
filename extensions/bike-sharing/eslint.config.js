const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  // Tests and their mocks run in Jest only; they are not part of the extension.
  { ignores: ["src/__tests__/**", "src/__mocks__/**"] },
  ...raycastConfig,
]);
