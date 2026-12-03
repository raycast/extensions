import { lstat, readFile, realpath, unlink } from "node:fs/promises";
import path from "node:path";

export const zenBridgeMarker = "// App Hopper Zen workspace bridge v1";
export const defaultZenResources = "/Applications/Zen.app/Contents/Resources";

export function zenBridgeFiles(resources: string) {
  return {
    config: path.join(resources, "app-hopper-zen.cfg"),
    prefs: path.join(resources, "defaults/pref/app-hopper-zen.js"),
  };
}

/** Validate both files before removing the loader, then the script it references. */
export async function removeZenWorkspaceBridge(resources: string): Promise<boolean> {
  const { config, prefs } = zenBridgeFiles(resources);
  const owned: string[] = [];
  for (const file of [prefs, config]) {
    const info = await lstat(file).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!info) continue;
    const expected = path.join(await realpath(resources), path.relative(resources, file));
    if (
      !info.isFile() ||
      (await realpath(file)) !== expected ||
      !(await readFile(file, "utf8")).startsWith(zenBridgeMarker + "\n")
    ) {
      throw new Error(`Refusing to remove unmanaged file: ${file}`);
    }
    owned.push(file);
  }
  for (const file of owned) {
    await unlink(file).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  return owned.length > 0;
}
