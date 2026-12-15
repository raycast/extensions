import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Where OpenCode reads configuration from, and in what order.
 *
 * Precedence (lowest → highest), per https://opencode.ai/docs/config/:
 *   1. global      ~/.config/opencode/opencode.json(c)
 *   2. project     opencode.json(c) in every directory from the filesystem root down to the project
 *   3. dot-dir     .opencode/opencode.json(c) in those same directories, farthest → closest
 *   4. system      /Library/Application Support/opencode (macOS) — managed, read-only for users
 *
 * The TUI settings file (cli.json) is separate and only exists globally.
 */

export type LayerKind = "global" | "project" | "dot-dir" | "system";
export type ConfigFileKind = "opencode" | "cli";

export interface ConfigLayer {
  /** Stable identifier, unique within one resolution. */
  id: string;
  kind: LayerKind;
  /** Directory the layer belongs to (the project directory for project/dot-dir layers). */
  dir: string;
  /** Path of the config file. When no file exists, the path a new file would be created at. */
  path: string;
  exists: boolean;
  /** True when more than one candidate file exists in the same place (e.g. opencode.json and opencode.jsonc). */
  duplicates: string[];
  readOnly: boolean;
}

export interface PathEnv {
  env?: NodeJS.ProcessEnv;
  home?: string;
  platform?: NodeJS.Platform;
  /** Injected for tests. */
  exists?: (p: string) => boolean;
}

const CONFIG_BASENAMES = { opencode: ["opencode.json", "opencode.jsonc"], cli: ["cli.json", "cli.jsonc"] } as const;

function defaults(options: PathEnv = {}) {
  return {
    env: options.env ?? process.env,
    home: options.home ?? os.homedir(),
    platform: options.platform ?? process.platform,
    exists: options.exists ?? ((p: string) => fs.existsSync(p)),
  };
}

export function expandHome(p: string, home = os.homedir()): string {
  if (p === "~") return home;
  if (p.startsWith("~/")) return path.join(home, p.slice(2));
  return p;
}

export function contractHome(p: string, home = os.homedir()): string {
  if (p === home) return "~";
  if (p.startsWith(home + path.sep)) return "~" + p.slice(home.length);
  return p;
}

/** The user's global OpenCode config directory (honours XDG_CONFIG_HOME). */
export function globalConfigDir(options: PathEnv = {}): string {
  const { env, home } = defaults(options);
  if (env.XDG_CONFIG_HOME) return path.join(env.XDG_CONFIG_HOME, "opencode");
  return path.join(home, ".config", "opencode");
}

/** Machine-wide managed config directory. */
export function systemConfigDir(options: PathEnv = {}): string {
  const { env, platform } = defaults(options);
  if (platform === "darwin") return "/Library/Application Support/opencode";
  if (platform === "win32") return path.join(env.ProgramData ?? "C:\\ProgramData", "opencode");
  return "/etc/opencode";
}

/**
 * Find the config file of a kind inside a directory. Returns the first existing candidate,
 * or the default (non-c) name when none exists.
 */
export function findConfigFile(
  dir: string,
  kind: ConfigFileKind = "opencode",
  options: PathEnv = {},
): { path: string; exists: boolean; duplicates: string[] } {
  const { exists } = defaults(options);
  const candidates = CONFIG_BASENAMES[kind].map((name) => path.join(dir, name));
  const found = candidates.filter((c) => exists(c));
  if (found.length === 0) return { path: candidates[0], exists: false, duplicates: [] };
  return { path: found[0], exists: true, duplicates: found.slice(1) };
}

function layer(id: string, kind: LayerKind, dir: string, options: PathEnv, readOnly = false): ConfigLayer {
  const file = findConfigFile(dir, "opencode", options);
  return { id, kind, dir, path: file.path, exists: file.exists, duplicates: file.duplicates, readOnly };
}

/** Directories from the filesystem root down to `dir` (inclusive), farthest first. */
export function ancestorsFarthestFirst(dir: string): string[] {
  const resolved = path.resolve(dir);
  const chain: string[] = [];
  let current = resolved;
  for (;;) {
    chain.push(current);
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return chain.reverse();
}

export function globalLayer(options: PathEnv = {}): ConfigLayer {
  return layer("global", "global", globalConfigDir(options), options);
}

export function systemLayer(options: PathEnv = {}): ConfigLayer {
  return layer("system", "system", systemConfigDir(options), options, true);
}

export function cliConfigFile(options: PathEnv = {}): { path: string; exists: boolean; duplicates: string[] } {
  return findConfigFile(globalConfigDir(options), "cli", options);
}

/**
 * Every layer that applies when OpenCode runs in `projectDir`, lowest precedence first.
 * Without a project directory only the global and system layers are returned.
 *
 * Layers that don't exist are only included for the project directory itself (so the UI can
 * offer to create them); missing ancestor files are skipped.
 */
export function resolveLayers(projectDir?: string, options: PathEnv = {}): ConfigLayer[] {
  const layers: ConfigLayer[] = [globalLayer(options)];
  if (projectDir) {
    const project = path.resolve(projectDir);
    const globalPath = layers[0].path;
    const chain = ancestorsFarthestFirst(project);
    const direct: ConfigLayer[] = [];
    const dotDir: ConfigLayer[] = [];
    for (const dir of chain) {
      const isProject = dir === project;
      const d = layer(`project:${dir}`, "project", dir, options);
      if ((d.exists || isProject) && d.path !== globalPath) direct.push(d);
      const o = layer(`dot-dir:${dir}`, "dot-dir", path.join(dir, ".opencode"), options);
      o.dir = dir;
      if ((o.exists || isProject) && o.path !== globalPath) dotDir.push(o);
    }
    layers.push(...direct, ...dotDir);
  }
  layers.push(systemLayer(options));
  return layers;
}

/** Folders that hold markdown-defined entities next to a config layer. */
export function entityDir(
  layerDir: string,
  kind: LayerKind,
  entity: "agents" | "commands" | "skills" | "themes" | "plugins",
): string {
  return kind === "project" || kind === "dot-dir"
    ? path.join(layerDir, ".opencode", entity)
    : path.join(layerDir, entity);
}
