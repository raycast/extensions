const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  ...raycastConfig,
  {
    rules: {
        "@typescript-eslint/no-explicit-any": "off",
        "@typescript-eslint/no-non-null-assertion": "off",
        "@typescript-eslint/no-var-requires": "off",
        "no-case-declarations": "off",
        "@typescript-eslint/no-require-imports": "off",
        "@typescript-eslint/no-unused-expressions": "off"
    }
  }
]);
// {
//     "root": true,
//     "env": {
//       "es2020": true,
//       "node": true
//     },
//     "parser": "@typescript-eslint/parser",
//     "plugins": ["@typescript-eslint"],
//     "extends": ["eslint:recommended", "plugin:@typescript-eslint/recommended", "prettier"],
//     "rules": {
//     }
// }