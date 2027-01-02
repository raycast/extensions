import { fileURLToPath } from "node:url";
import {
  agents,
  connectionState,
  findNode,
  updateConnection,
} from "./src/hook-config.ts";

const [operation, ...requested] = process.argv.slice(2);
const providers = requested.length
  ? [...new Set(requested)]
  : Object.keys(agents);
if (
  !["install", "remove", "status"].includes(operation) ||
  providers.some((name) => !Object.hasOwn(agents, name))
) {
  console.error(
    "Usage: npm run hooks -- install|remove|status [" +
      Object.keys(agents).join("|") +
      "] …",
  );
  process.exit(1);
}

const node = operation === "install" ? await findNode() : undefined;
if (operation === "install" && !node) {
  console.error("Agent Status requires Node.js 22 or later.");
  process.exit(1);
}
const recorder = fileURLToPath(
  new URL("./assets/hooks/record-event.mjs", import.meta.url),
);
for (const provider of providers) {
  try {
    if (operation !== "status")
      await updateConnection(provider, node ? { node, recorder } : undefined);
    const state = await connectionState(provider);
    console.log(provider + ": " + state);
    if (state === "unreadable") process.exitCode = 1;
  } catch (error) {
    console.error(provider + ": " + error.message);
    process.exitCode = 1;
  }
}
