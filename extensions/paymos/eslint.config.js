/* eslint-disable @typescript-eslint/no-require-imports */
const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  {
    ignores: ["dist/**", "node_modules/**", "raycast-env.d.ts"],
  },
  ...raycastConfig,
]);
