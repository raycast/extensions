import { constants as fsConstants, lstatSync, openSync, closeSync, readSync, fstatSync } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

const DEFAULT_BRIDGE_PORT = 42829;
const MAX_CONTROL_FILE_BYTES = 4096;

/** Operating system platform identifier used to locate default mxr config directories. */
export type BridgePlatform = "darwin" | "linux" | "win32" | (string & {});

/** Options for discovering the local mxr bridge port and bearer token files on disk. */
export interface LocalBridgeDiscoveryOptions {
  /** Explicit mxr profile config directory containing `bridge-port` and `bridge-token`. */
  configDir?: string | undefined;
  /** Explicit path to the `bridge-port` file. Overrides directory discovery. */
  bridgePortPath?: string | undefined;
  /** Explicit path to the `bridge-token` file. Overrides directory discovery. */
  bridgeTokenPath?: string | undefined;
  /** Profile instance name (defaults to `MXR_INSTANCE` or `"mxr"`). */
  instance?: string | undefined;
  /** Environment variable map (defaults to `process.env`). */
  env?: Record<string, string | undefined> | undefined;
  /** Target platform override for directory resolution. */
  platform?: BridgePlatform | undefined;
  /** Home directory override for directory resolution. */
  homeDir?: string | undefined;
  /** When true on Unix, refuses to read token files with group or world permission bits set. */
  strictPermissions?: boolean | undefined;
}

/** Discovered local bridge endpoint and optional bearer token read from disk. */
export interface LocalBridgeConnection {
  baseUrl: string;
  port: number;
  configDir?: string;
  token?: string;
}

function parsePort(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const port = Number.parseInt(trimmed, 10);
  return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : undefined;
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]" || host === "mxr.localhost";
}

async function readSafeSmallFile(filePath: string, strictPermissions = false): Promise<string | undefined> {
  try {
    const linkStat = await lstat(filePath);
    if (linkStat.isSymbolicLink() || !linkStat.isFile()) return undefined;
    if (linkStat.size > MAX_CONTROL_FILE_BYTES) return undefined;
    const flags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0);
    const handle = await open(filePath, flags);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > MAX_CONTROL_FILE_BYTES) return undefined;
      if (strictPermissions && process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
        return undefined;
      }
      const buffer = Buffer.alloc(stat.size);
      const { bytesRead } = await handle.read(buffer, 0, stat.size, 0);
      const trimmed = buffer.subarray(0, bytesRead).toString("utf8").trim();
      return trimmed.length > 0 ? trimmed : undefined;
    } finally {
      await handle.close();
    }
  } catch {
    return undefined;
  }
}

function readSafeSmallFileSync(filePath: string): string | undefined {
  try {
    const linkStat = lstatSync(filePath);
    if (linkStat.isSymbolicLink() || !linkStat.isFile()) return undefined;
    if (linkStat.size > MAX_CONTROL_FILE_BYTES) return undefined;
    const flags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0);
    const fd = openSync(filePath, flags);
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.size > MAX_CONTROL_FILE_BYTES) return undefined;
      const buffer = Buffer.alloc(stat.size);
      const bytesRead = readSync(fd, buffer, 0, stat.size, 0);
      const trimmed = buffer.subarray(0, bytesRead).toString("utf8").trim();
      return trimmed.length > 0 ? trimmed : undefined;
    } finally {
      closeSync(fd);
    }
  } catch {
    return undefined;
  }
}

/** Returns the candidate mxr profile config directories for the given platform and environment. */
export function defaultBridgeConfigDirs(options: LocalBridgeDiscoveryOptions = {}): string[] {
  const env = options.env ?? process.env;
  const explicitDir = options.configDir?.trim() || env.MXR_CONFIG_DIR?.trim();
  if (explicitDir) return [explicitDir];

  const platform = options.platform ?? process.platform;
  const home = options.homeDir ?? homedir();
  const instance = options.instance?.trim() || env.MXR_INSTANCE?.trim() || "mxr";
  const dirs: string[] = [];

  if (platform === "darwin") {
    dirs.push(join(home, "Library", "Application Support", instance));
  } else if (platform === "win32") {
    const appData = env.APPDATA?.trim() || join(home, "AppData", "Roaming");
    dirs.push(join(appData, instance));
  } else {
    const xdgConfig = env.XDG_CONFIG_HOME?.trim();
    if (xdgConfig && isAbsolute(xdgConfig)) {
      dirs.push(join(xdgConfig, instance));
    }
    dirs.push(join(home, ".config", instance));
  }

  const fallback = join(home, ".config", instance);
  if (!dirs.includes(fallback)) dirs.push(fallback);
  return dirs;
}

/** Reads a validated TCP port from an explicit `bridge-port` file path, rejecting symlinks and oversized files. */
export async function readBridgePortFile(filePath: string): Promise<number | undefined> {
  return parsePort(await readSafeSmallFile(filePath));
}

/** Synchronously reads a validated TCP port from an explicit `bridge-port` file path. */
export function readBridgePortFileSync(filePath: string): number | undefined {
  return parsePort(readSafeSmallFileSync(filePath));
}

/** Reads `bridge-port` inside a config directory. */
export async function readBridgePort(dir: string): Promise<number | undefined> {
  return await readBridgePortFile(join(dir, "bridge-port"));
}

/** Synchronously reads `bridge-port` inside a config directory. */
export function readBridgePortSync(dir: string): number | undefined {
  return readBridgePortFileSync(join(dir, "bridge-port"));
}

/** Reads a bridge bearer token from an explicit `bridge-token` file path, rejecting symlinks. */
export async function readBridgeTokenFile(
  filePath: string,
  options?: { strictPermissions?: boolean },
): Promise<string | undefined> {
  return await readSafeSmallFile(filePath, options?.strictPermissions ?? false);
}

/** Reads `bridge-token` inside a config directory. */
export async function readBridgeToken(
  dir: string,
  options?: { strictPermissions?: boolean },
): Promise<string | undefined> {
  return await readBridgeTokenFile(join(dir, "bridge-token"), options);
}

/** Synchronously resolves the local bridge base URL from environment overrides or `bridge-port` on disk. */
export function resolveLocalBridgeUrlSync(options: LocalBridgeDiscoveryOptions = {}): string {
  const env = options.env ?? process.env;
  const explicitUrl = env.MXR_BRIDGE_URL?.trim();
  if (explicitUrl) return explicitUrl.replace(/\/+$/, "");

  const portPath = options.bridgePortPath?.trim() || env.MXR_BRIDGE_PORT_PATH?.trim();
  if (portPath) {
    const port = readBridgePortFileSync(portPath);
    return `http://127.0.0.1:${port ?? DEFAULT_BRIDGE_PORT}`;
  }

  for (const dir of defaultBridgeConfigDirs(options)) {
    const port = readBridgePortSync(dir);
    if (port !== undefined) return `http://127.0.0.1:${port}`;
  }

  return `http://127.0.0.1:${DEFAULT_BRIDGE_PORT}`;
}

/** Discovers the local bridge URL, port, config directory, and bearer token without leaking local tokens to remote URLs. */
export async function discoverLocalBridge(options: LocalBridgeDiscoveryOptions = {}): Promise<LocalBridgeConnection> {
  const env = options.env ?? process.env;
  const explicitUrl = env.MXR_BRIDGE_URL?.trim();
  const explicitPortPath = options.bridgePortPath?.trim() || env.MXR_BRIDGE_PORT_PATH?.trim();
  const explicitTokenPath = options.bridgeTokenPath?.trim() || env.MXR_BRIDGE_TOKEN_PATH?.trim();
  const strictPermissions = options.strictPermissions ?? false;
  const dirs = defaultBridgeConfigDirs(options);

  if (explicitUrl) {
    const parsedUrl = new URL(explicitUrl);
    const urlPort = parsedUrl.port ? Number.parseInt(parsedUrl.port, 10) : parsedUrl.protocol === "https:" ? 443 : 80;
    const token = explicitTokenPath
      ? await readBridgeTokenFile(explicitTokenPath, { strictPermissions })
      : isLoopbackHost(parsedUrl.hostname) && options.configDir?.trim()
        ? await readBridgeToken(options.configDir.trim(), { strictPermissions })
        : undefined;
    return {
      baseUrl: parsedUrl.href.replace(/\/+$/, ""),
      port: urlPort,
      configDir: options.configDir?.trim() || undefined,
      token,
    };
  }

  let matchedDir: string | undefined;
  let port: number | undefined;

  if (explicitPortPath) {
    port = await readBridgePortFile(explicitPortPath);
  } else {
    for (const dir of dirs) {
      const candidate = await readBridgePort(dir);
      if (candidate !== undefined) {
        port = candidate;
        matchedDir = dir;
        break;
      }
    }
  }

  const resolvedPort = port ?? DEFAULT_BRIDGE_PORT;
  const baseUrl = `http://127.0.0.1:${resolvedPort}`;

  let token: string | undefined;
  if (explicitTokenPath) {
    token = await readBridgeTokenFile(explicitTokenPath, { strictPermissions });
  } else if (matchedDir) {
    token = await readBridgeToken(matchedDir, { strictPermissions });
  } else if (!explicitPortPath) {
    for (const dir of dirs) {
      const candidate = await readBridgeToken(dir, { strictPermissions });
      if (candidate) {
        token = candidate;
        matchedDir = dir;
        break;
      }
    }
  }

  return {
    baseUrl,
    port: resolvedPort,
    configDir: matchedDir ?? dirs[0],
    token,
  };
}
