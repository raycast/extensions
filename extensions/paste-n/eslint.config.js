const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  ...raycastConfig,
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.ts"],
    rules: { "max-params": ["error", 2] },
  },
]);
