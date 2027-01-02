const js = require("@eslint/js");
const ts = require("@typescript-eslint/eslint-plugin");
const parser = require("@typescript-eslint/parser");
const hooks = require("eslint-plugin-react-hooks");
const prettier = require("eslint-plugin-prettier");
const promise = require("eslint-plugin-promise");

module.exports = [
  { ignores: ["dist/**", "coverage/**", "raycast-env.d.ts", "jest.config.ts"] },
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { parser, parserOptions: { project: "./tsconfig.json" } },
    plugins: { "@typescript-eslint": ts, "react-hooks": hooks, prettier, promise },
    rules: {
      ...js.configs.recommended.rules,
      ...ts.configs["eslint-recommended"].overrides[0].rules,
      ...ts.configs.recommended.rules,
      ...promise.configs.recommended.rules,
      ...require("eslint-config-prettier").rules,
      "prettier/prettier": "error",
      "@typescript-eslint/no-unnecessary-type-constraint": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          "argsIgnorePattern": "^_",
          "caughtErrorsIgnorePattern": "^_",
          "destructuredArrayIgnorePattern": "^_",
          "varsIgnorePattern": "^_"
        }
      ],
      "react-hooks/rules-of-hooks": "error",
      "@typescript-eslint/ban-ts-comment": "off",
      "promise/always-return": "off",
      "require-await": "error"
    },
  },
];
