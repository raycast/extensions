import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const mockPath = (name: string) => fileURLToPath(new URL(`./tests/mocks/${name}.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@raycast/api": mockPath("raycast-api"),
      "@raycast/utils": mockPath("raycast-utils"),
    },
  },
});
