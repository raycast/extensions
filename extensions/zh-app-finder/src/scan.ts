import { homedir } from "node:os";
import { readdir, realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";

export type App = {
  name: string;
  localizedName?: string;
  path: string;
  bundleId?: string;
  systemCategory?: string;
  // Set only after metadata has been parsed, never by a quick path scan.
  metadataStamp?: string;
};
export const roots = [
  "/Applications",
  join(homedir(), "Applications"),
  "/System/Applications",
  "/System/Library/CoreServices/Applications",
  "/System/Library/CoreServices/Finder.app",
];
export function stem(path: string) {
  return basename(path)
    .replace(/\.app$/i, "")
    .normalize("NFC");
}
const excluded =
  /(?:\.app\/|\/(?:\.Trash|\.Trashes|\.Trash-\d+|AppTranslocation|Backups\.backupdb)\/|^\/Volumes\/[^/]+\/\.background\/)/i;
export function visible(path: string) {
  return (
    isAbsolute(path) &&
    /\.app$/i.test(path) &&
    !excluded.test(path) &&
    !path.includes("/../") &&
    !path.includes("\0") &&
    !basename(path).startsWith(".")
  );
}

// Raycast covers registered apps outside the standard directories. Walk the
// common roots too, stopping at bundle boundaries and skipping directory links.
export async function scan(
  registered: App[],
  locations = roots,
  stamps?: Map<string, string>,
) {
  const paths = new Map<string, App>();
  async function walk(path: string, depth = 0): Promise<void> {
    if (/\.app$/i.test(path)) {
      if (visible(path)) paths.set(path, { path, name: stem(path) });
      return;
    }
    if (depth > 10) return;
    const files = await readdir(path, { withFileTypes: true }).catch(() => []);
    for (const f of files) {
      if (
        f.name.startsWith(".") ||
        /\.(?:framework|bundle|plugin|xcodeproj|pkg|kext|photoslibrary|dSYM)$/i.test(
          f.name,
        ) ||
        f.name === "node_modules"
      )
        continue;
      if (f.isDirectory() || (f.isSymbolicLink() && /\.app$/i.test(f.name)))
        await walk(join(path, f.name), depth + 1);
    }
  }
  await Promise.all(locations.map((p) => walk(p)));
  for (const { path, name, bundleId, localizedName } of registered) {
    if (visible(path))
      paths.set(path, {
        path,
        name: name || stem(path),
        bundleId,
        localizedName,
      });
  }
  const unique = new Map<string, App>();
  const list = [...paths.values()].sort(
    (a, b) =>
      Number(b.path.startsWith("/Applications/")) -
        Number(a.path.startsWith("/Applications/")) ||
      a.path.localeCompare(b.path),
  );
  for (let i = 0; i < list.length; i += 24) {
    const checked = await Promise.all(
      list.slice(i, i + 24).map(async (app) => {
        try {
          const canonical = await realpath(app.path);
          if (!visible(canonical)) return;
          const file = await stat(join(canonical, "Contents", "Info.plist"));
          if (!file.isFile()) return;
          stamps?.set(
            app.path,
            [file.dev, file.ino, file.size, file.mtimeMs, file.ctimeMs].join(
              ":",
            ),
          );
          return { canonical, app };
        } catch {
          return;
        }
      }),
    );
    for (const item of checked) {
      if (!item) continue;
      const { canonical, app } = item;
      const old = unique.get(canonical);
      unique.set(
        canonical,
        old
          ? {
              ...app,
              ...old,
              bundleId: old.bundleId || app.bundleId,
              localizedName: old.localizedName || app.localizedName,
            }
          : app,
      );
    }
  }
  return [...unique.values()];
}
