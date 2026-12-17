import { defineConfig } from "eslint/config";
import raycastConfig from "@raycast/eslint-config";

export default defineConfig([
  ...raycastConfig,
  {
    files: ["src/shared/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/entities/*", "@/features/*", "@/tools/*", "../entities/*", "../features/*"],
              message: "FSD boundary violation: shared/ may not import from entities/, features/, or tools/.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/entities/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/features/*", "@/tools/*", "../features/*"],
              message: "FSD boundary violation: entities/ may not import from features/ or tools/.",
            },
          ],
        },
      ],
    },
  },
]);
