import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export type PlatformPaths = { mac?: string; win?: string; linux?: string };

/** Pick the path key matching `platform`; returns "" if absent. */
function pickPath(paths: PlatformPaths, platform: NodeJS.Platform): string {
  if (platform === "darwin") return paths.mac ?? "";
  if (platform === "win32") return paths.win ?? "";
  return paths.linux ?? "";
}

type ResolveContext = { platform: NodeJS.Platform; home: string; roaming?: string; local?: string };
const defaultCtx = (): ResolveContext => ({
  platform: process.platform,
  home: os.homedir(),
  roaming: process.env.APPDATA,
  local: process.env.LOCALAPPDATA,
});

function profileRoot(relative: string, ctx: ResolveContext): string {
  const match = ctx.platform === "win32" && /^AppData\/(Roaming|Local)\/(.+)$/.exec(relative);
  if (match) {
    const root = match[1] === "Roaming" ? ctx.roaming : ctx.local;
    if (root) return path.join(root, match[2]);
  }
  return path.join(ctx.home, relative);
}

/**
 * Find the most-recently-used Firefox-format profile in the platform-appropriate
 * base directory. A profile qualifies only if its `cookies.sqlite` exists, so an
 * empty/never-launched profile doesn't shadow a real one. Returns "" if no
 * profile qualifies or the directory can't be read.
 */
export function findFirefoxProfile(paths: PlatformPaths, ctx: ResolveContext = defaultCtx()): string {
  const rel = pickPath(paths, ctx.platform);
  if (!rel) return "";
  const base = profileRoot(rel, ctx);
  let best: { full: string; mtime: number } | undefined;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(base, { withFileTypes: true });
  } catch {
    return "";
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(base, entry.name);
    try {
      if (!fs.existsSync(path.join(full, "cookies.sqlite"))) continue;
      const mtime = fs.statSync(full).mtimeMs;
      if (!best || mtime > best.mtime) best = { full, mtime };
    } catch {
      /* skip a profile we can't read or stat */
    }
  }
  return best?.full ?? "";
}

/**
 * Locate a Chromium-format browser's default profile. Returns `<base>/Default`
 * when its `Cookies` (older Chromium) or `Network/Cookies` (newer Chromium)
 * file exists; otherwise "".
 */
export function findChromiumProfile(paths: PlatformPaths, ctx: ResolveContext = defaultCtx()): string {
  const rel = pickPath(paths, ctx.platform);
  if (!rel) return "";
  const root = profileRoot(rel, ctx);
  const hasCookies = (folder: string) =>
    fs.existsSync(path.join(folder, "Cookies")) || fs.existsSync(path.join(folder, "Network", "Cookies"));
  const profile = path.join(root, "Default");
  if (hasCookies(profile)) return profile;
  try {
    const profiles = fs
      .readdirSync(root)
      .filter((name) => /^Profile \d+$/.test(name))
      .map((name) => path.join(root, name))
      .filter(hasCookies);
    return profiles.length === 1 ? profiles[0] : "";
  } catch {
    return "";
  }
}

type Browser = {
  id: string;
  label: string;
  resolve(ctx: ResolveContext): string;
};

const capitalize = (s: string): string => (s.length === 0 ? s : s[0].toUpperCase() + s.slice(1));

const native = (id: string): Browser => ({
  id,
  label: capitalize(id),
  resolve: () => id,
});

const firefoxFork = (id: string, label: string, paths: PlatformPaths): Browser => ({
  id,
  label,
  resolve(ctx) {
    const p = findFirefoxProfile(paths, ctx);
    return p ? `firefox:${p}` : "";
  },
});

const chromiumFork = (id: string, label: string, paths: PlatformPaths): Browser => ({
  id,
  label,
  resolve(ctx) {
    const p = findChromiumProfile(paths, ctx);
    return p ? `chromium:${p}` : "";
  },
});

// Keep in sync with the `cookiesFromBrowser` dropdown in package.json.
export const BROWSERS: Browser[] = [
  native("chrome"),
  native("chromium"),
  native("firefox"),
  native("safari"),
  native("edge"),
  native("brave"),
  native("opera"),
  native("vivaldi"),
  native("librewolf"),
  firefoxFork("zen", "Zen", {
    win: "AppData/Roaming/zen/Profiles",
    mac: "Library/Application Support/zen/Profiles",
    linux: ".zen",
  }),
  firefoxFork("floorp", "Floorp", {
    win: "AppData/Roaming/Floorp/Profiles",
    mac: "Library/Application Support/Floorp/Profiles",
  }),
  chromiumFork("arc", "Arc", {
    win: "AppData/Local/Arc/User Data",
    mac: "Library/Application Support/Arc/User Data",
  }),
];

const LIBREWOLF_PROFILES: PlatformPaths = {
  win: "AppData/Roaming/librewolf/Profiles",
  mac: "Library/Application Support/librewolf/Profiles",
  linux: ".librewolf",
};

export type ResolvedBrowser = {
  spec: string;
  label: string;
  warning?: string;
};

/**
 * Translate the user's preference selection into the value gallery-dl wants,
 * plus a user-facing label and an optional warning when the selection isn't
 * usable. Callers short-circuit on `warning` with a Failure toast.
 */
export function resolveBrowser(id: string, customSpec?: string, ctx: ResolveContext = defaultCtx()): ResolvedBrowser {
  if (!id) return { spec: "", label: "" };
  if (id === "safari" && ctx.platform === "win32")
    return {
      spec: "",
      label: "Safari",
      warning: "Safari cookies are unavailable on Windows. Choose another browser in preferences.",
    };

  if (id === "custom") {
    const spec = (customSpec ?? "").trim();
    return spec
      ? { spec, label: `Custom (${spec})` }
      : {
          spec: "",
          label: "Custom",
          warning: "Custom is selected but no Custom Browser Spec is set in preferences.",
        };
  }

  const entry = BROWSERS.find((b) => b.id === id);
  if (!entry) return { spec: id, label: id };

  const spec = entry.resolve(ctx);
  if (spec) return { spec, label: entry.label };
  return {
    spec: "",
    label: entry.label,
    warning: `No ${entry.label} profile with cookies was found. Make sure ${entry.label} is installed and has been opened at least once, or use a Custom Browser Spec.`,
  };
}

/**
 * The same selection for yt-dlp. Its `--cookies-from-browser` takes the same
 * specs as gallery-dl's, except that it doesn't know LibreWolf by name: that
 * one is given as a Firefox profile path.
 */
export function resolveVideoBrowser(
  id: string,
  customSpec?: string,
  ctx: ResolveContext = defaultCtx(),
): ResolvedBrowser {
  if (id !== "librewolf") return resolveBrowser(id, customSpec, ctx);
  const profile = findFirefoxProfile(LIBREWOLF_PROFILES, ctx);
  return profile
    ? { spec: `firefox:${profile}`, label: "Librewolf" }
    : {
        spec: "",
        label: "Librewolf",
        warning:
          "No Librewolf profile with cookies was found. Make sure Librewolf has been opened at least once, or use a Custom Browser Spec.",
      };
}
