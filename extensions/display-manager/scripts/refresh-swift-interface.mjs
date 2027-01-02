import { readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
// The official 1.1.0 generator omits inputFiles from its build command.
// Invalidate only its generated interfaces; retain compiled Swift dependencies.
async function invalidate(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await invalidate(file);
    else if (
      entry.isFile() &&
      path.basename(directory) === "RaycastTypeScriptPlugin" &&
      ["raycast.d.ts", "raycast.js"].includes(entry.name)
    )
      await rm(file);
  }
}
await invalidate(path.join(root, "swift/.build/plugins/outputs"));
await invalidate(
  path.join(
    root,
    "swift/.raycast-swift-build/Build/Intermediates.noindex/BuildToolPluginIntermediates",
  ),
);
