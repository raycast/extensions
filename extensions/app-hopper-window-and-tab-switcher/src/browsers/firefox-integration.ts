import { createHash, randomUUID } from "node:crypto";
import {
  access,
  chmod,
  constants,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { geckoConfig, type GeckoBrowserId } from "./gecko-config";
import { getNativeExecutable, nativeHelperArguments } from "../helpers/swift-package";

export const FIREFOX_DIRECTORY = path.join(homedir(), "Library/Application Support/raycast-app-hopper-firefox");
export const FIREFOX_HOST_NAME = "app_hopper.firefox";
export const FIREFOX_ADDON_ID = "app-hopper-firefox@chenghsj";

export const ZEN_DIRECTORY = path.join(homedir(), "Library/Application Support/raycast-app-hopper-zen");

export function geckoDirectory(id: GeckoBrowserId = "firefox") {
  return id === "zen" ? ZEN_DIRECTORY : FIREFOX_DIRECTORY;
}

function integrationPaths(id: GeckoBrowserId = "firefox") {
  const config = geckoConfig(id);
  return {
    manifestPath: path.join(
      homedir(),
      "Library/Application Support/Mozilla/NativeMessagingHosts",
      `${config.hostName}.json`,
    ),
  };
}

function expectedHost(id: GeckoBrowserId, executable: string) {
  const config = geckoConfig(id);
  const paths = integrationPaths(id);
  const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  const command = [executable, ...nativeHelperArguments("firefox-bridge", ["--directory", geckoDirectory(id)])];
  // Firefox launches a reviewable text script; the executable is produced by ray build.
  const launcher = `#!/bin/sh\nexec ${command.map(quote).join(" ")}\n`;
  const hash = createHash("sha256").update(launcher).digest("hex").slice(0, 12);
  const binary = path.join(geckoDirectory(id), `${config.binaryPrefix}-${hash}`);
  const manifest = {
    name: config.hostName,
    description: `App Hopper ${config.appName} integration`,
    path: binary,
    type: "stdio",
    allowed_extensions: [config.addonId],
  };
  return { ...paths, binary, manifest, launcher };
}

async function isExecutable(file: string) {
  const info = await lstat(file).catch(() => null);
  if (!info?.isFile() || !info.size || !(info.mode & 0o111)) return false;
  return access(file, constants.X_OK).then(
    () => true,
    () => false,
  );
}

function ownsHostRegistration(value: unknown, id: GeckoBrowserId, directory: string): value is { path: string } {
  if (!value || typeof value !== "object") return false;
  const manifest = value as { name?: unknown; path?: unknown; allowed_extensions?: unknown };
  const config = geckoConfig(id);
  const allowed = JSON.stringify(manifest.allowed_extensions);
  return (
    manifest.name === config.hostName &&
    (allowed === JSON.stringify([config.addonId]) ||
      (id === "zen" && allowed === JSON.stringify(["app-hopper-zen@chenghsj"]))) &&
    typeof manifest.path === "string" &&
    path.dirname(manifest.path) === directory &&
    new RegExp(`^${config.binaryPrefix}-[a-f0-9]{12}$`).test(path.basename(manifest.path))
  );
}

// Raycast installs Store and development builds in separate extension directories.
// Both builds use the same per-browser native messaging registration.
async function isSiblingAppHopperHelper(executable: string, current: string) {
  const suffix = "/assets/compiled_raycast_swift/app-hopper-native";
  if (!current.endsWith(suffix) || !executable.endsWith(suffix)) return false;
  const extensions = path.dirname(current.slice(0, -suffix.length));
  const extension = executable.slice(0, -suffix.length);
  if (path.dirname(extension) !== extensions || path.normalize(extension) !== extension) return false;
  const root = path.join(await realpath(extensions), path.basename(extension));
  if ((await realpath(executable)) !== root + suffix) return false;
  const metadata = path.join(root, "package.json");
  if (!(await lstat(metadata)).isFile()) return false;
  const pkg = JSON.parse(await readFile(metadata, "utf8"));
  return pkg.name === "app-hopper-window-and-tab-switcher" && pkg.author === "chenghsj";
}

export async function isFirefoxHostInstalled(id: GeckoBrowserId = "firefox"): Promise<boolean> {
  try {
    const manifest = JSON.parse(await readFile(integrationPaths(id).manifestPath, "utf8"));
    if (!ownsHostRegistration(manifest, id, geckoDirectory(id)) || !(await isExecutable(manifest.path))) return false;
    const launcher = await readFile(manifest.path, "utf8");
    // Read only the quoted path, then regenerate and compare the entire script and
    // hashed registration. Never run a launcher to discover what it points to.
    const executable = /^#!\/bin\/sh\nexec '((?:[^'\n]|'\\'')+)' /.exec(launcher)?.[1].replaceAll("'\\''", "'");
    if (!executable || !path.isAbsolute(executable)) return false;
    const expected = expectedHost(id, executable);
    if (launcher !== expected.launcher || !isDeepStrictEqual(manifest, expected.manifest)) return false;
    const current = await getNativeExecutable();
    if (current !== executable && !(await isSiblingAppHopperHelper(executable, current))) return false;
    return await isExecutable(executable);
  } catch {
    return false;
  }
}

export async function hasFirefoxHostRegistration(id: GeckoBrowserId = "firefox"): Promise<boolean> {
  return (await stat(integrationPaths(id).manifestPath).catch(() => null))?.isFile() ?? false;
}

type HostOperation = { kind: "install" | "remove"; done: Promise<void> };
const hostOperations = new Map<GeckoBrowserId, HostOperation>();

function enqueueHostOperation(id: GeckoBrowserId, kind: HostOperation["kind"], perform: () => Promise<void>) {
  const pending = hostOperations.get(id);
  // Each cleanup needs its own companion removal results.
  if (kind === "install" && pending?.kind === kind) return pending.done;

  const done = (async () => {
    // Removal can clean up a partial installation. Installation requires removal to succeed first.
    if (kind === "remove") await pending?.done.catch(() => {});
    else await pending?.done;
    await perform();
  })().finally(() => {
    if (hostOperations.get(id)?.done === done) hostOperations.delete(id);
  });
  hostOperations.set(id, { kind, done });
  return done;
}

/** Install per-user files only; Firefox owns the helper process, with no login item or daemon. */
export function installFirefoxHost(id: GeckoBrowserId = "firefox"): Promise<void> {
  return enqueueHostOperation(id, "install", () => installHost(id));
}

async function installHost(id: GeckoBrowserId): Promise<void> {
  const directory = geckoDirectory(id);
  const expected = expectedHost(id, await getNativeExecutable());
  const manifestPath = expected.manifestPath;
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
  const validLauncher =
    (await isExecutable(expected.binary)) &&
    (await readFile(expected.binary, "utf8").catch(() => "")) === expected.launcher;
  if (!validLauncher) {
    const temp = `${expected.binary}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, expected.launcher, { mode: 0o700, flag: "wx" });
      await chmod(temp, 0o700);
      await rename(temp, expected.binary);
    } finally {
      await rm(temp, { force: true });
    }
  }
  await mkdir(path.dirname(manifestPath), { recursive: true });
  const temp = `${manifestPath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(expected.manifest, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    await rename(temp, manifestPath);
  } finally {
    await rm(temp, { force: true });
  }
}

/** Remove only this integration's files; preserve AX helpers and unrelated native manifests. */
export function removeFirefoxHost(disconnect: () => Promise<void>, id: GeckoBrowserId = "firefox"): Promise<void> {
  return enqueueHostOperation(id, "remove", () => removeHost(disconnect, id));
}

async function removeHost(disconnect: () => Promise<void>, id: GeckoBrowserId): Promise<void> {
  const config = geckoConfig(id);
  const directory = geckoDirectory(id);
  const manifestPath = integrationPaths(id).manifestPath;
  const directoryInfo = await lstat(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (directoryInfo && !directoryInfo.isDirectory()) throw new Error(`Unexpected helper directory: ${directory}`);
  const raw = await readFile(manifestPath, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (raw !== null) {
    let manifest: unknown;
    try {
      manifest = JSON.parse(raw);
    } catch {
      manifest = null;
    }
    if (!ownsHostRegistration(manifest, id, directory)) {
      throw new Error(`The ${config.appName} native manifest is not owned by App Hopper; it was left unchanged`);
    }
    await rm(manifestPath, { force: true });
  }
  // Removing the manifest first prevents Firefox from starting another helper during cleanup.
  await disconnect();
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const file of files) {
    if (new RegExp(`^${config.binaryPrefix}-[a-f0-9]{12}$`).test(file))
      await rm(path.join(directory, file), { force: true });
  }
  await rm(path.join(directory, "companion"), { recursive: true, force: true });
  await rm(path.join(directory, "module-cache"), { recursive: true, force: true });
  await rmdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT" && error.code !== "ENOTEMPTY") throw error;
  });
}
