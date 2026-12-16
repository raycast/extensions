import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Chart labels depend on the time zone; pin it so results match on every machine.
process.env.TZ = "UTC";

const ci = Boolean(process.env.CI);

export default defineConfig({
  resolve: {
    alias: {
      // The real packages only work inside Raycast.
      "@raycast/api": fileURLToPath(new URL("./test/mocks/raycast-api.ts", import.meta.url)),
      "@raycast/utils": fileURLToPath(new URL("./test/mocks/raycast-utils.ts", import.meta.url)),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // In CI, also write a JSON report for the job summary and a self-contained HTML report for the artifact.
    reporters: ci
      ? [
          "default",
          ["json", { outputFile: "reports/vitest.json" }],
          ["html", { outputDir: "reports/html", singleFile: true }],
        ]
      : ["default"],
  },
});
