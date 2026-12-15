import { createHash, randomUUID } from "node:crypto";
import { link, lstat, mkdir, readFile, readdir, realpath, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { execBinary, getRaycastPaths } from "../helpers/applescript";
import { geckoConfig } from "./gecko-config";

export const zenBridgeMarker = "// App Hopper Zen workspace bridge v1";
export const defaultZenApp = "/Applications/Zen.app";
export const defaultZenResources = path.join(defaultZenApp, "Contents/Resources");
const configName = "app-hopper-zen.cfg";
const bundledHash = "c4fe9874a244a8c6f42b6faa1925a5bb78a2e9f9355fc82a8dc757724d1afe58";
const loader = `${zenBridgeMarker}
pref("general.config.filename", "${configName}");
pref("general.config.obscure_value", 0);
pref("general.config.sandbox_enabled", false);
`;

export type ZenBridgeStatus =
  "missing" | "installed" | "outdated" | "incomplete" | "conflict" | "unavailable" | "removal-only";
export type ZenBridgeAction = "install" | "update" | "remove";

export function zenBridgeFiles(resources: string) {
  return {
    config: path.join(resources, configName),
    prefs: path.join(resources, "defaults/pref/app-hopper-zen.js"),
  };
}

class BridgeConflict extends Error {}

async function fileInfo(file: string) {
  return lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

async function zenResources(appPath: string) {
  if (!path.isAbsolute(appPath) || path.extname(appPath) !== ".app") throw new Error("Invalid Zen location.");
  const app = await realpath(appPath);
  const resources = path.join(app, "Contents/Resources");
  const { stdout } = await execBinary("/usr/bin/plutil", [
    "-extract",
    "CFBundleIdentifier",
    "raw",
    "-o",
    "-",
    path.join(app, "Contents/Info.plist"),
  ]);
  if (stdout.trim() !== geckoConfig("zen").bundleId || (await realpath(resources)) !== resources) {
    throw new Error("Could not verify the selected Zen application.");
  }
  return resources;
}

async function readBundledConfig() {
  const assets = getRaycastPaths().assetsPath ?? path.resolve("assets");
  const config = await readFile(path.join(assets, configName), "utf8");
  if (createHash("sha256").update(config).digest("hex") !== bundledHash) {
    throw new Error("Workspace Bridge integrity check failed. Reinstall App Hopper.");
  }
  return config;
}

async function readOwned(file: string) {
  const info = await fileInfo(file);
  if (!info) return;
  if (info.isFile() && info.nlink === 1) {
    const content = await readFile(file, "utf8");
    if (content.startsWith(zenBridgeMarker + "\n")) return content;
  }
  throw new BridgeConflict(`Refusing to change unmanaged file: ${file}`);
}

async function inspectFiles(resources: string) {
  const { config, prefs } = zenBridgeFiles(resources);
  for (const dir of [resources, path.join(resources, "defaults"), path.dirname(prefs)]) {
    const info = await fileInfo(dir);
    if (info && !info.isDirectory()) throw new BridgeConflict(`Unexpected Zen directory: ${dir}`);
  }
  return { config: await readOwned(config), prefs: await readOwned(prefs) };
}

async function checkAutoConfig(prefs: string) {
  const dir = path.dirname(prefs);
  if (!(await fileInfo(dir))) return;
  for (const name of await readdir(dir)) {
    if (name === path.basename(prefs) || !name.toLowerCase().endsWith(".js")) continue;
    const file = path.join(dir, name);
    if (
      !(await lstat(file)).isFile() ||
      /general\.config\.(filename|sandbox_enabled|obscure_value)/.test(await readFile(file, "utf8"))
    ) {
      throw new BridgeConflict(`Existing AutoConfig setup: ${name}. No files changed.`);
    }
  }
}

export async function getZenWorkspaceBridgeStatus(appPath = defaultZenApp): Promise<ZenBridgeStatus> {
  let removable = false;
  try {
    const resources = await zenResources(appPath);
    const current = await inspectFiles(resources);
    // An unrelated AutoConfig or a damaged bundled asset must not trap an existing installation.
    removable = !!(current.config || current.prefs);
    await checkAutoConfig(zenBridgeFiles(resources).prefs);
    const bundled = await readBundledConfig();
    if (!current.config && !current.prefs) return "missing";
    if (!current.config || !current.prefs) return "incomplete";
    return current.config === bundled && current.prefs === loader ? "installed" : "outdated";
  } catch (error) {
    if (removable) return "removal-only";
    return error instanceof BridgeConflict ? "conflict" : "unavailable";
  }
}

// Stage each file beside its destination. Never truncate a file that Zen could
// be reading, or overwrite a new file that appeared after the ownership check.
async function replaceOwned(file: string, expected: string | undefined, content: string) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, content, { flag: "wx", mode: 0o644 });
    if (expected === undefined) {
      await link(temp, file);
    } else {
      if ((await readOwned(file)) !== expected) throw new Error("Zen configuration changed. Check Connection again.");
      await rename(temp, file);
    }
  } finally {
    await unlink(temp).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

export async function installZenWorkspaceBridge(resources: string, source: string) {
  if (!source.startsWith(zenBridgeMarker + "\n")) throw new Error("Invalid workspace bridge.");
  const { config, prefs } = zenBridgeFiles(resources);
  const previous = await inspectFiles(resources);
  await checkAutoConfig(prefs);
  await mkdir(path.dirname(prefs), { recursive: true });
  // Publish the loader last. Undo only our own config if the loader cannot be written.
  if (previous.config !== source) await replaceOwned(config, previous.config, source);
  try {
    if (previous.prefs !== loader) await replaceOwned(prefs, previous.prefs, loader);
  } catch (error) {
    if (previous.config !== source && (await readOwned(config)) === source) {
      if (previous.config === undefined) await unlink(config);
      else await replaceOwned(config, source, previous.config);
    }
    throw error;
  }
}

/** Validate both files before removing the loader, then the script it references. */
export async function removeZenWorkspaceBridge(resources: string): Promise<boolean> {
  const { config, prefs } = zenBridgeFiles(resources);
  const previous = await inspectFiles(resources);
  if (previous.prefs) await unlink(prefs);
  if (previous.config) await unlink(config);
  return !!(previous.prefs || previous.config);
}

export async function changeZenWorkspaceBridge(action: ZenBridgeAction, appPath = defaultZenApp) {
  const resources = await zenResources(appPath);
  if (action === "remove") {
    await removeZenWorkspaceBridge(resources);
  } else {
    await installZenWorkspaceBridge(resources, await readBundledConfig());
  }
}
