import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    alias: {
      "@raycast/api": path.resolve(
        import.meta.dirname,
        "src/__tests__/raycast-mock.ts",
      ),
      "@raycast/utils": path.resolve(
        import.meta.dirname,
        "src/__tests__/raycast-utils-mock.ts",
      ),
    },
  },
});
