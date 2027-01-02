/**
 * Resolved facts about the user's configuration
 *
 * Answers questions that cannot be learned by reading the file itself:
 * whether an alias shadows a real command, whether a sourced file exists,
 * and whether a listed plugin is installed.
 *
 * All checks are pure Node filesystem lookups — no subprocess is ever
 * spawned. Results are cached for the session. A resolution failure
 * degrades to "unknown" (or no answer) rather than surfacing an error:
 * a false "missing" is worse than no answer.
 */

import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parsePathEntries } from "../utils/parsers";
import { getZshrcPath } from "./zsh";

/** Three-valued answer for facts that may be undecidable. */
export type ResolvedFact = "yes" | "no" | "unknown";

/** Session caches, keyed per fact type. */
const shadowCache = new Map<string, string | null>();
const existsCache = new Map<string, ResolvedFact>();
const pluginCache = new Map<string, ResolvedFact>();
let configPathDirsCache: string[] | null = null;
let configContentCache: string | null | undefined;

/** Clear all session caches (exposed for tests). */
export function clearResolveCaches(): void {
  shadowCache.clear();
  existsCache.clear();
  pluginCache.clear();
  configPathDirsCache = null;
  configContentCache = undefined;
}

/** The config file's content, read once per session; null when unreadable. */
function getConfigContent(): string | null {
  if (configContentCache !== undefined) {
    return configContentCache;
  }
  try {
    configContentCache = readFileSync(getZshrcPath(), "utf8");
  } catch {
    configContentCache = null;
  }
  return configContentCache;
}

/**
 * The raw value of a variable assigned in the config, or undefined.
 *
 * Accepts every declaration form zsh does — `export VAR=…`,
 * `typeset/declare [-flags] VAR=…`, and a plain `VAR=…` assignment,
 * which is how `ZSH_CUSTOM` is commonly set.
 */
function getConfigAssignment(variable: string): string | undefined {
  const content = getConfigContent();
  if (content === null) {
    return undefined;
  }
  const regex = new RegExp(
    `^\\s*(?:(?:export|typeset(?:\\s+-[A-Za-z]+)*|declare(?:\\s+-[A-Za-z]+)*)\\s+)?${variable}=(.*?)\\s*$`,
    "gm",
  );
  // Last assignment wins, as it would in the shell.
  let value: string | undefined;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    if (match[1]) {
      value = match[1];
    }
  }
  return value;
}

export interface ExpandUserPathOptions {
  /**
   * When true (default), unquoted whitespace and shell command separators end
   * the operand (appropriate for raw shell arguments like `source ...`).
   * Set to false for already-unquoted path segments (e.g. parsed PATH entries)
   * so embedded directory spaces are preserved.
   */
  splitOnWhitespace?: boolean;
}

/**
 * Expand a leading `~`, `$HOME` or `${HOME}` in a path.
 *
 * Returns `null` when the value still contains shell syntax after
 * expansion (e.g. `${XDG_CACHE_HOME:-$HOME/.cache}`, `$ZSH/oh-my-zsh.sh`,
 * or embedded command substitution) — the caller must treat that as
 * "unknown", never as "missing".
 */
export function expandUserPath(
  raw: string,
  home: string = homedir(),
  options: ExpandUserPathOptions = {},
): string | null {
  const splitOnWhitespace = options.splitOnWhitespace ?? true;
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }

  // Parse concatenated shell word segments (unquoted, double-quoted, single-quoted)
  // while following zsh expansion semantics per segment:
  // - leading unquoted `~` or `~/` expands to `home`
  // - unquoted and double-quoted segments expand unescaped `$HOME` / `${HOME}`
  // - single-quoted segments suppress all expansion
  let expanded = "";
  let i = 0;
  let unquotedAtStart = true;

  while (i < trimmed.length) {
    const ch = trimmed[i]!;

    if (ch === "'") {
      unquotedAtStart = false;
      const close = trimmed.indexOf("'", i + 1);
      if (close === -1) {
        return null;
      }
      const segment = trimmed.slice(i + 1, close);
      // Unexpanded variable/backtick syntax inside literal quotes is treated as
      // undecidable rather than risking a false missing-file alarm.
      if (/[$`]/.test(segment)) {
        return null;
      }
      expanded += segment;
      i = close + 1;
      continue;
    }

    if (ch === '"') {
      unquotedAtStart = false;
      i += 1;
      let closed = false;
      while (i < trimmed.length) {
        const c = trimmed[i]!;
        if (c === "\\") {
          const next = trimmed[i + 1];
          if (next === undefined) {
            return null;
          }
          if (next === '"' || next === "\\" || next === "$" || next === "`") {
            expanded += next;
            i += 2;
            continue;
          }
          expanded += c;
          i += 1;
          continue;
        }
        if (c === '"') {
          closed = true;
          i += 1;
          break;
        }
        if (c === "$") {
          if (trimmed.startsWith("${HOME}", i)) {
            expanded += home;
            i += "${HOME}".length;
            continue;
          }
          if (/^\$HOME(?![A-Za-z0-9_])/.test(trimmed.slice(i))) {
            expanded += home;
            i += "$HOME".length;
            continue;
          }
          return null;
        }
        if (c === "`") {
          return null;
        }
        expanded += c;
        i += 1;
      }
      if (!closed) {
        return null;
      }
      continue;
    }

    if (splitOnWhitespace) {
      if (
        /\s/.test(ch) ||
        ch === ";" ||
        ch === "&" ||
        ch === "|" ||
        ch === "<" ||
        ch === ">" ||
        ch === "(" ||
        ch === ")"
      ) {
        // Unquoted whitespace or shell command separator ends the operand
        break;
      }
    } else if (/\s/.test(ch) && trimmed.slice(i).trimStart().startsWith("#")) {
      // For already-unquoted values (e.g. PATH entries), preserve embedded spaces
      // and only strip a trailing inline `# comment`.
      break;
    }

    if (ch === "#") {
      // Unquoted `#` at start of operand is a comment; otherwise literal in zsh
      if (i === 0) {
        return null;
      }
      expanded += ch;
      i += 1;
      continue;
    }

    if (ch === "\\") {
      unquotedAtStart = false;
      const next = trimmed[i + 1];
      if (next === undefined) {
        return null;
      }
      expanded += next;
      i += 2;
      continue;
    }

    if (unquotedAtStart && expanded.length === 0 && ch === "~") {
      const next = trimmed[i + 1];
      if (next === undefined || next === "/" || /\s/.test(next)) {
        expanded += home;
        i += 1;
        unquotedAtStart = false;
        continue;
      }
    }

    unquotedAtStart = false;

    if (ch === "$") {
      if (trimmed.startsWith("${HOME}", i)) {
        expanded += home;
        i += "${HOME}".length;
        continue;
      }
      if (/^\$HOME(?![A-Za-z0-9_])/.test(trimmed.slice(i))) {
        expanded += home;
        i += "$HOME".length;
        continue;
      }
      return null;
    }

    if (ch === "`") {
      return null;
    }

    expanded += ch;
    i += 1;
  }

  return expanded.length > 0 ? expanded : null;
}

/** True when the path exists and is an executable regular file. */
function isExecutableFile(filePath: string): boolean {
  try {
    const stat = statSync(filePath);
    return stat.isFile() && (stat.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

/**
 * PATH directories declared in the user's config file, expanded and
 * deduplicated. Unexpandable entries are skipped. Read once per session.
 */
function getConfigPathDirs(home: string = homedir()): string[] {
  if (configPathDirsCache !== null) {
    return configPathDirsCache;
  }
  let dirs: string[] = [];
  const content = getConfigContent();
  if (content !== null) {
    dirs = parsePathEntries(content)
      .flatMap((entry) => entry.entry.split(":"))
      .map((dir) => expandUserPath(dir, home, { splitOnWhitespace: false }))
      .filter((dir): dir is string => dir !== null);
  }
  configPathDirsCache = dirs;
  return dirs;
}

/**
 * Find the executable a command name resolves to, scanning the
 * environment PATH plus the PATH entries declared in the config.
 *
 * Returns the full path of the first match, or `null` when nothing on
 * PATH carries that name. Used to answer "does this alias shadow a real
 * command?".
 */
export function findShadowedExecutable(
  name: string,
  envPath: string | undefined = process.env["PATH"],
  extraDirs?: string[],
  home: string = homedir(),
): string | null {
  // Path separators in a name make it a path, not a PATH lookup.
  if (name.length === 0 || name.includes("/")) {
    return null;
  }

  // The result depends on every argument, so the cache key must too —
  // a name-only key would serve stale answers to callers with custom PATHs,
  // and [] (scan nothing extra) must not collide with undefined (scan the
  // config-declared PATH dirs).
  const cacheKey = `${name}\0${envPath ?? ""}\0${extraDirs === undefined ? "<config>" : extraDirs.join(":")}\0${home}`;
  const cached = shadowCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const dirs = [...(envPath ?? "").split(":").filter(Boolean), ...(extraDirs ?? getConfigPathDirs(home))];
  const seen = new Set<string>();
  let found: string | null = null;
  for (const dir of dirs) {
    if (seen.has(dir)) {
      continue;
    }
    seen.add(dir);
    const candidate = join(dir, name);
    if (isExecutableFile(candidate)) {
      found = candidate;
      break;
    }
  }

  shadowCache.set(cacheKey, found);
  return found;
}

/**
 * Does a sourced file exist on disk?
 *
 * "unknown" when the path cannot be expanded without a shell;
 * "no" only when the expanded path definitively does not exist.
 */
export function sourceFileExists(rawPath: string, home: string = homedir()): ResolvedFact {
  const cacheKey = `${rawPath}\0${home}`;
  const cached = existsCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const expanded = expandUserPath(rawPath, home);
  let fact: ResolvedFact;
  if (expanded === null) {
    fact = "unknown";
  } else {
    try {
      statSync(expanded);
      fact = "yes";
    } catch (error) {
      // Only a definitive absence is "no". Any other failure (EACCES,
      // ELOOP, …) means the file may exist but we cannot tell — a false
      // "missing" is worse than no answer.
      const code = error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
      fact = code === "ENOENT" || code === "ENOTDIR" ? "no" : "unknown";
    }
  }

  existsCache.set(cacheKey, fact);
  return fact;
}

/**
 * Is an Oh My Zsh plugin present in the plugins directory?
 *
 * Checks `$ZSH_CUSTOM/plugins`, `$ZSH/plugins` and `~/.oh-my-zsh/plugins`
 * (custom first, mirroring OMZ's own precedence). `ZSH` and `ZSH_CUSTOM`
 * are taken from the process environment first, then from `export`
 * declarations in the config file — Raycast's environment rarely carries
 * them, but the user's zshrc often declares them.
 *
 * When no plugins directory exists at all — e.g. a different plugin
 * manager — the answer is "unknown", not "no": absence of Oh My Zsh says
 * nothing about whether zinit or antigen installed the plugin. The same
 * applies when a declared root cannot be expanded without a shell: a
 * plugin missing from the scannable roots may live in the unscannable
 * one.
 */
export function pluginInstalled(
  name: string,
  home: string = homedir(),
  env: NodeJS.ProcessEnv = process.env,
): ResolvedFact {
  if (name.length === 0) {
    return "unknown";
  }

  const envZsh = env["ZSH"];
  const configZsh = envZsh === undefined ? getConfigAssignment("ZSH") : undefined;
  const envCustom = env["ZSH_CUSTOM"];
  const configCustom = envCustom === undefined ? getConfigAssignment("ZSH_CUSTOM") : undefined;

  const zshKey = envZsh !== undefined ? `env:${envZsh}` : `cfg:${configZsh ?? ""}`;
  const customKey = envCustom !== undefined ? `env:${envCustom}` : `cfg:${configCustom ?? ""}`;
  const cacheKey = `${name}\0${home}\0${zshKey}\0${customKey}`;
  const cached = pluginCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  let hasUnresolvableRoot = false;
  // Environment-provided paths are already resolved by the OS/shell and must
  // be used literally so embedded spaces are not truncated by shell-word parsing;
  // only raw config file assignments go through `expandUserPath`.
  const resolveRoot = (envVal: string | undefined, configDecl: string | undefined, fallback: string): string => {
    if (envVal !== undefined) {
      return envVal.length > 0 ? envVal : fallback;
    }
    if (!configDecl) {
      return fallback;
    }
    const expanded = expandUserPath(configDecl, home);
    if (expanded === null) {
      hasUnresolvableRoot = true;
      return fallback;
    }
    return expanded;
  };

  const omzRoot = resolveRoot(envZsh, configZsh, join(home, ".oh-my-zsh"));
  const customRoot = resolveRoot(envCustom, configCustom, join(omzRoot, "custom"));
  const pluginRoots = [join(customRoot, "plugins"), join(omzRoot, "plugins")];

  const isDefinitiveAbsence = (error: unknown): boolean => {
    const code = error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
    return code === "ENOENT" || code === "ENOTDIR";
  };

  let fact: ResolvedFact = "unknown";
  let sawPluginsDir = false;
  let sawUndecidable = false;
  for (const root of pluginRoots) {
    let rootIsDir = false;
    try {
      rootIsDir = statSync(root).isDirectory();
    } catch (error) {
      // A root we cannot even stat (EACCES, …) may still hold the plugin.
      if (!isDefinitiveAbsence(error)) {
        sawUndecidable = true;
      }
      continue;
    }
    if (!rootIsDir) {
      continue;
    }
    sawPluginsDir = true;
    try {
      if (statSync(join(root, name)).isDirectory()) {
        fact = "yes";
        break;
      }
    } catch (error) {
      if (!isDefinitiveAbsence(error)) {
        sawUndecidable = true;
      }
    }
  }
  if (fact !== "yes" && sawPluginsDir) {
    // A definite "no" is only safe when every declared root was actually
    // scanned and every miss was a definitive absence.
    fact = hasUnresolvableRoot || sawUndecidable ? "unknown" : "no";
  }

  pluginCache.set(cacheKey, fact);
  return fact;
}
