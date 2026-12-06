import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** `npm run stress`: only the large-tree tests, with their timing output. */
export default defineConfig({
  resolve: {
    alias: { "@raycast/api": fileURLToPath(new URL("./tests/mocks/raycast-api.ts", import.meta.url)) },
  },
  test: { include: ["tests/stress/**/*.stress.test.ts"], environment: "node", disableConsoleIntercept: true },
});
