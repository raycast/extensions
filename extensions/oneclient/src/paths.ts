import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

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

export function dataDir() {
  const config = configDir();
  let moved: string | undefined;
  try {
    moved = JSON.parse(readFileSync(join(config, "settings.json"), "utf8")).data_dir;
  } catch {
    moved = undefined;
  }
  return moved || config;
}

export function databasePath() {
  return join(dataDir(), "user_data.db");
}

export function instanceDir(folder: string) {
  return join(dataDir(), "clusters", folder);
}

export function gameDir(folder: string, kind: number) {
  const instance = instanceDir(folder);
  if (kind !== 0 || existsSync(join(instance, ".dedicated_directory"))) return instance;

  let group: string;
  try {
    group = readFileSync(join(instance, ".shared_group"), "utf8").trim();
  } catch {
    group = "";
  }
  const isName = group !== "" && group !== "." && group !== ".." && !/[\\/]/.test(group);
  return isName ? join(dataDir(), "shared", group) : join(dataDir(), ".minecraft");
}

export const latestLog = ({ folder_name, kind }: { folder_name: string; kind: number }) =>
  join(gameDir(folder_name, kind), "logs", "latest.log");

export function artPath(folder: string, version: string, cover: string | null) {
  if (cover && existsSync(join(instanceDir(folder), cover))) return join(instanceDir(folder), cover);

  const caches = join(dataDir(), "metadata", "caches");
  let arts: Record<string, string>;
  try {
    arts = JSON.parse(readFileSync(join(caches, "version-arts.json"), "utf8"));
  } catch {
    return undefined;
  }
  const parts = version.split(".");
  while (parts.length && !arts[parts.join(".")]) parts.pop();
  const cached = (path: string) => {
    const hash = createHash("sha1").update(`https://data-v2.polyfrost.org${path}`).digest("hex");
    return [1200, 2560, 512].map((size) => join(caches, "images", `${hash}_${size}.webp`)).find(existsSync);
  };
  return cached(arts[parts.join(".")] ?? arts.default) ?? cached(arts.default);
}
