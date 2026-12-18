import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Follows OneClient's `paths.rs`: an older install location wins over the current one. */
function configDir() {
  const windows = process.platform === "win32";
  const appSupport = join(homedir(), "Library", "Application Support");
  const legacy = windows
    ? join(process.env.LOCALAPPDATA ?? "", "Polyfrost", "OneClient", "data")
    : join(appSupport, "org.Polyfrost.OneClient");
  return existsSync(join(legacy, "settings.json"))
    ? legacy
    : join(windows ? (process.env.APPDATA ?? "") : appSupport, "Polyfrost", "OneClient");
}

/** Where instances and the database live. The user can move it. */
function dataDir() {
  const config = configDir();
  let moved: string | undefined;
  try {
    moved = JSON.parse(readFileSync(join(config, "settings.json"), "utf8")).data_dir;
  } catch {
    // No settings file yet
  }
  return moved || config;
}

export function databasePath() {
  return join(dataDir(), "user_data.db");
}

export function instanceDir(folder: string) {
  return join(dataDir(), "clusters", folder);
}

/** The folder Minecraft runs in. Some instances have their own, others share one. */
export function gameDir(folder: string, kind: number) {
  const instance = instanceDir(folder);
  if (kind !== 0 || existsSync(join(instance, ".dedicated_directory"))) return instance;

  let group = "";
  try {
    group = readFileSync(join(instance, ".shared_group"), "utf8").trim();
  } catch {
    // Not in a group
  }
  const isName = group !== "" && group !== "." && group !== ".." && !/[\\/]/.test(group);
  return isName ? join(dataDir(), "shared", group) : join(dataDir(), ".minecraft");
}

/** An instance's own cover, or else the version art OneClient has already downloaded. */
export function artPath(folder: string, version: string, cover: string | null) {
  if (cover && existsSync(join(instanceDir(folder), cover))) return join(instanceDir(folder), cover);

  const caches = join(dataDir(), "metadata", "caches");
  let arts: Record<string, string>;
  try {
    arts = JSON.parse(readFileSync(join(caches, "version-arts.json"), "utf8"));
  } catch {
    return undefined;
  }
  // 1.21.11 has its own art, 1.8.9 uses the one for 1.8.
  const parts = version.split(".");
  while (parts.length && !arts[parts.join(".")]) parts.pop();
  const cached = (path: string) => {
    const hash = createHash("sha1").update(`https://data-v2.polyfrost.org${path}`).digest("hex");
    return [1200, 2560, 512].map((size) => join(caches, "images", `${hash}_${size}.webp`)).find(existsSync);
  };
  return cached(arts[parts.join(".")] ?? arts.default) ?? cached(arts.default);
}
