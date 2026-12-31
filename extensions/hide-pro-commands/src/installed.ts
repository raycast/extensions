// Finds the "Ask …" commands Raycast adds for installed extensions that have AI tools.
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { CATALOG, type Group, type Item } from "./catalog.ts";

const EXTENSIONS = join(homedir(), ".config", "raycast", "extensions");
// Store extensions live in folders named by their UUID, which is also their ID in Raycast.
// Local development ones use "<author>/<name>" instead and are skipped.
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type Manifest = {
  title?: string;
  tools?: unknown[];
  ai?: { mcp?: unknown };
};

export function askCommand(uuid: string, manifest: Manifest): Item | undefined {
  const { title } = manifest;
  if (!title || !(manifest.tools?.length || manifest.ai?.mcp)) return undefined;
  return { id: `c:n:${uuid}::-::__ai_extension`, title: `Ask ${title}`, kind: "command" };
}

export async function installedAskCommands(folder = EXTENSIONS): Promise<Item[]> {
  const names = await readdir(folder).catch(() => []);
  const found = await Promise.all(
    names
      .filter((name) => UUID.test(name))
      .map(async (name) => {
        try {
          return askCommand(name, JSON.parse(await readFile(join(folder, name, "package.json"), "utf8")));
        } catch {
          return undefined; // A broken or half-installed extension has nothing to list.
        }
      }),
  );
  return found.filter((item) => item !== undefined).sort((a, b) => a.title.localeCompare(b.title));
}

/** Built-in Pro commands plus the ones from installed extensions. */
export async function loadCatalog(folder?: string): Promise<Group[]> {
  const items = await installedAskCommands(folder);
  return items.length > 0 ? [...CATALOG, { extensionId: "installed", title: "Installed Extensions", items }] : CATALOG;
}
