const raycastConfig = require("@raycast/eslint-config");

module.exports = [
  ...raycastConfig,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
];
