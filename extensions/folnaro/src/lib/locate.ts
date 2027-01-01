import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { FolnaroError } from "./errors";

/** Bundle ID of the Folnaro app. */
export const BUNDLE_ID = "app.folnaro.mac";

/** Path of the helper inside the app bundle (docs/mcp/README.md, "Where the server lives"). */
export const HELPER_IN_BUNDLE = join("Contents", "MacOS", "folnaro-mcp");

/** What macOS itself requires of Folnaro's helper: signed by the Mac App Store or by Folnaro's team. */
const HELPER_REQUIREMENT =
  'identifier "app.folnaro.mac.mcp" and anchor apple generic and (certificate leaf[field.1.2.840.113635.100.6.1.9] ' +
  "or certificate 1[field.1.2.840.113635.100.6.2.6] and certificate leaf[field.1.2.840.113635.100.6.1.13] " +
  'and certificate leaf[subject.OU] = "AY9VQ7X6DM")';

export interface HelperCommand {
  command: string;
  args: string[];
  /** The app bundle, when the helper is the bundled one. */
  appPath?: string;
}

export interface LocateOptions {
  /** Preference "Folnaro App": Folnaro.app, its folnaro-mcp, or a Node script that speaks the same protocol. */
  overridePath?: string;
  /** Node binary to run a `.mjs`/`.js` override with (Raycast's own `process.execPath`). */
  nodePath?: string;
  /** Extra app locations, e.g. from Spotlight (`mdfind kMDItemCFBundleIdentifier == app.folnaro.mac`). */
  spotlightPaths?: () => string[];
  exists?: (path: string) => boolean;
  isExecutable?: (path: string) => boolean;
  /** Whether a helper found through Spotlight carries Folnaro's signature. */
  isSigned?: (path: string) => boolean;
  home?: string;
}

function defaultIsExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Checks the helper's code signature; any app can claim Folnaro's bundle ID, but not its signature. */
export function isSignedHelper(path: string): boolean {
  try {
    execFileSync("/usr/bin/codesign", ["--verify", `-R=${HELPER_REQUIREMENT}`, path], {
      stdio: "ignore",
      timeout: 5000,
    });
    return true;
  } catch {
    return false;
  }
}

/** Places Folnaro is usually installed, in order. */
export function candidateApps(home: string = homedir()): string[] {
  return ["/Applications/Folnaro.app", join(home, "Applications", "Folnaro.app")];
}

/**
 * Finds the helper to start. Throws `appNotInstalled` when no Folnaro.app is found, and
 * `helperMissing` when the app is there but has no executable folnaro-mcp (an old or damaged copy).
 * Spotlight also finds apps in places like Downloads, so a helper from there must carry Folnaro's signature.
 */
export function locateHelper(options: LocateOptions = {}): HelperCommand {
  const exists = options.exists ?? existsSync;
  const isExecutable = options.isExecutable ?? defaultIsExecutable;

  const override = options.overridePath?.trim();
  if (override) {
    const chosen = override.startsWith("~/") ? join(options.home ?? homedir(), override.slice(2)) : override;
    // The file picker selects an app as a whole and cannot look inside it.
    const path = /\.app\/?$/.test(chosen) ? join(chosen, HELPER_IN_BUNDLE) : chosen;
    if (!exists(path)) {
      throw new FolnaroError("helperMissing", `No helper at ${path}.`);
    }
    if (/\.(mjs|cjs|js)$/.test(path)) {
      return { command: options.nodePath ?? process.execPath, args: [path] };
    }
    if (!isExecutable(path)) {
      throw new FolnaroError("helperMissing", `${path} is not executable.`);
    }
    return { command: path, args: [] };
  }

  const apps = candidateApps(options.home);
  let app = apps.find((path) => exists(path));
  if (!app && options.spotlightPaths) {
    const isSigned = options.isSigned ?? isSignedHelper;
    app = options.spotlightPaths().find((path) => {
      if (!path.endsWith(".app") || !exists(path)) return false;
      const helper = join(path, HELPER_IN_BUNDLE);
      return !exists(helper) || isSigned(helper);
    });
  }
  if (!app) {
    throw new FolnaroError("appNotInstalled", "Folnaro.app was not found.");
  }
  const helper = join(app, HELPER_IN_BUNDLE);
  if (!exists(helper) || !isExecutable(helper)) {
    throw new FolnaroError("helperMissing", `${helper} is missing or not executable.`);
  }
  return { command: helper, args: [], appPath: app };
}
