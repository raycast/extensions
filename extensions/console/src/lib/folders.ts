import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

/**
 * Splits what is typed in the folder picker. A path such as `~/pro` moves to its parent and filters there;
 * anything else only filters the folder that is open.
 */
export function resolveQuery(query: string, open: string, home = homedir()): { folder: string; filter: string } {
  const text = query.trimStart();
  if (text === "~" || text === "..") return { folder: text === "~" ? home : path.dirname(open), filter: "" };
  if (!text.includes("/")) return { folder: open, filter: text };
  const full = path.resolve(open, text.replace(/^~(?=\/)/, home));
  return text.endsWith("/")
    ? { folder: full, filter: "" }
    : { folder: path.dirname(full), filter: path.basename(full) };
}

/** Names of the folders inside `folder`. Hidden ones are only listed when the filter asks for them. */
export async function listFolders(folder: string, showHidden: boolean): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  const names = await Promise.all(
    entries
      .filter((entry) => showHidden || !entry.name.startsWith("."))
      .map(async (entry) => {
        if (entry.isDirectory()) return entry.name;
        if (!entry.isSymbolicLink()) return undefined;
        const isFolder = await stat(path.join(folder, entry.name)).then(
          (stats) => stats.isDirectory(),
          () => false,
        );
        return isFolder ? entry.name : undefined;
      }),
  );
  return names.filter((name) => name !== undefined).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** The path in `cd <path>`, or in a line that is only a path. Undefined for every other command. */
export function typedPath(line: string): string | undefined {
  const text = line.trimStart();
  if (/[;&|<>]/.test(text)) return undefined;
  const match = /^cd\s+(.*)$/.exec(text)?.[1] ?? (/^(?:~$|~\/|\/|\.\.?\/)/.test(text) ? text : undefined);
  return match?.replace(/^["']|["']$/g, "").replace(/\\(.)/g, "$1");
}
