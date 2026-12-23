import { fileURLToPath } from "node:url";
import { createShortcutCommands, listWorkspaces } from "../src/spencer.ts";

const helperPath = fileURLToPath(new URL("../assets/spencer.sh", import.meta.url));
const directory = process.argv[2];

if (!directory) {
  console.error("Usage: npm run sync-shortcuts -- /path/to/script-commands");
  process.exit(2);
}

try {
  const names = await listWorkspaces(helperPath);
  await createShortcutCommands(helperPath, directory, names);
  console.log(`Created ${names.length} Raycast Script Command(s) in ${directory}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
