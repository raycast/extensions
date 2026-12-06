import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@raycast/api": fileURLToPath(new URL("./tests/mocks/raycast-api.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    // The 100,000-file test runs on its own: npm run stress.
    exclude: ["tests/stress/**", "node_modules/**"],
    environment: "node",
    // So @raycast/utils (usePromise) also gets the mocked @raycast/api in render tests.
    server: { deps: { inline: ["@raycast/utils"] } },
    coverage: {
      provider: "v8",
      // The filesystem and operation engines carry FileKit's safety guarantees; keep them well tested.
      include: [
        "src/lib/{filesystem,operations,rename,archive,organize,scan,workflows,pdf,native,media,search,security,sync,intelligence}/**",
      ],
      reporter: ["text-summary"],
      thresholds: { lines: 95, functions: 89 },
    },
  },
});
