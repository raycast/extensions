import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    alias: { "@raycast/api": new URL("tests/raycast-stub.ts", import.meta.url).pathname },
  },
});
