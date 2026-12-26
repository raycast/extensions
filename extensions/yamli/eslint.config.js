const { defineConfig, globalIgnores } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  globalIgnores(["dist/", "raycast-env.d.ts", "**/*.generated.ts"]),
  ...raycastConfig,
  { files: ["eslint.config.js"], rules: { "@typescript-eslint/no-require-imports": "off" } },
]);
