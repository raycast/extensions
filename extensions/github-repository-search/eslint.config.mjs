import { defineConfig } from "eslint/config";
import raycastConfig from "@raycast/eslint-config";

export default defineConfig([
  { ignores: ["raycast-env.d.ts"] },
  ...raycastConfig,
  {
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
]);
