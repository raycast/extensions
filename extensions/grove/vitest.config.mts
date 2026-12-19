import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Tests build real git repos in temp folders; process starts are slow on Windows.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
