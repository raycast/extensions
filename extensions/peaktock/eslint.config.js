const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  // Build output, the generated Raycast types and this CommonJS config file.
  { ignores: ["dist/", "raycast-env.d.ts", "eslint.config.js"] },
  ...raycastConfig,
]);
