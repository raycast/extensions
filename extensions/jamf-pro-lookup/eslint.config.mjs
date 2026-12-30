import { defineConfig } from "eslint/config";
import raycastConfig from "@raycast/eslint-config";

export default defineConfig([
  ...raycastConfig,
  {
    // Cached queries take a cache key (tenant, API client and query name) as an
    // unused first argument so each gets its own cache entry; `_`-prefixed
    // parameters mark that.
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
]);
