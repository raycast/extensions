const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

module.exports = defineConfig([
  ...raycastConfig,
  {
    rules: {
      complexity: ["error", 20],
      "no-void": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "SwitchStatement",
          message:
            "Use match from ts-pattern for shaped branches, or a typed lookup table for a static mapping.",
        },
      ],
    },
  },
]);
