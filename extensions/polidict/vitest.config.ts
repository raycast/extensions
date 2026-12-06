import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    alias: {
      // The package ships types only; Raycast provides it at runtime.
      "@raycast/api": fileURLToPath(new URL("./test/raycast-api.ts", import.meta.url)),
    },
  },
});
