import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

/**
 * Path helpers. Grove stores full, normalized paths and compares them case-insensitively,
 * which matches the default file systems on Windows (NTFS) and macOS (APFS).
 */

/** Key for maps and sets of paths: paths that differ only in case are the same path. */
export function pathKey(p: string): string {
  return p.toLowerCase();
}

export function samePath(a: string, b: string): boolean {
  return pathKey(a) === pathKey(b);
}

/** Full path with the platform's separators and no trailing separator (except for a root). */
export function normalize(p: string): string {
  return path.resolve(p);
}

/**
 * The path as git writes it: links (symlinks, junctions) resolved and, on Windows, 8.3 short
 * names expanded. The path as given when it does not exist or cannot be read.
 */
export function realPath(p: string): string {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return p;
  }
}

/** Resolves `p` against `base` when it is relative, then normalizes it. */
export function resolveFrom(base: string, p: string): string {
  return path.resolve(base, p.trim());
}

/** True when `p` equals `folder` or lies below it (case-insensitive). */
export function isSameOrUnder(p: string, folder: string): boolean {
  const a = pathKey(p);
  const f = pathKey(folder);
  if (!a.startsWith(f)) {
    return false;
  }
  return a.length === f.length || a[f.length] === path.sep || f.endsWith(path.sep);
}

/** Last segment of a path (file or folder name). */
export function baseName(p: string): string {
  return path.basename(p);
}

/** Parent folder of a path. */
export function parentDir(p: string): string {
  return path.dirname(p);
}

/** File name without its last extension ("code.cmd" → "code"). */
export function nameWithoutExtension(p: string): string {
  const name = path.basename(p);
  const ext = path.extname(name);
  return ext ? name.slice(0, -ext.length) : name;
}

/**
 * An environment variable. Names are case-insensitive on Windows, also in a copy of
 * process.env (where PATH is usually spelled "Path").
 */
export function envValue(
  env: NodeJS.ProcessEnv,
  name: string,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  if (env[name] !== undefined || platform !== "win32") {
    return env[name];
  }
  const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : env[key];
}

export interface ExpandOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  home?: string;
}

/**
 * Expands environment variables in a path: `%NAME%` on Windows, `$NAME` / `${NAME}` elsewhere,
 * and a leading `~` everywhere. Unknown variables are left as they are.
 */
export function expandEnv(p: string, options: ExpandOptions = {}): string {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const home = options.home ?? os.homedir();
  const lookup = (name: string) => envValue(env, name, platform);

  let result = p;
  if (result === "~" || result.startsWith("~/") || result.startsWith("~\\")) {
    result = home + result.slice(1);
  }
  if (platform === "win32") {
    result = result.replace(/%([^%]+)%/g, (whole, name: string) => lookup(name) ?? whole);
  } else {
    result = result.replace(
      /\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g,
      (whole, braced: string | undefined, bare: string | undefined) => lookup(braced ?? bare ?? "") ?? whole,
    );
  }
  return result;
}
