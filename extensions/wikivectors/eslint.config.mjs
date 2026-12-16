import { defineConfig } from "eslint/config"
import raycast from "@raycast/eslint-config"

export default defineConfig([
  // Raycast generates it from the manifest.
  { ignores: ["raycast-env.d.ts"] },
  ...raycast,
])
