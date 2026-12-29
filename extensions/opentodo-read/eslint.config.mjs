import { defineConfig } from "eslint/config";
import raycastConfig from "@raycast/eslint-config";

export default defineConfig([
  ...raycastConfig,
  { ignores: ["dist/**", "node_modules/**"] },
  {
    rules: {
      "@raycast/prefer-title-case": ["warn", { extraFixedCaseWords: ["OpenTodo"] }],
    },
  },
]);
