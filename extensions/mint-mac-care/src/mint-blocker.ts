import { execFileSync } from "node:child_process";
import { existsSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * When Mint itself refuses a request, after the extension's own check passed (2026-11-23).
 *
 * The extension checks mint-cli when a command opens; mint-cli then checks the Mint.app it hands each request to
 * (`MintCLI/SurfaceCommand.swift`, `invokeApp`). Yukun's Mac had Mint from TestFlight (`com.mint.appstore`) in
 * Applications and a Mint Direct mint-cli in Homebrew's bin: every command opened, and every request came back as
 * Raycast's own toast, "Failed to fetch latest data · Mint.app failed signature verification." (her recording,
 * 2026-11-23 00:14; `cli-signature-checks.jsonl`: four `invalid` in 60–136 ms). Such a refusal is now the same
 * one-proposal page a command shows when it opens (Yukun, 2026-11-14: "every blocker: one proposal, one yes"), kept
 * until the app in Applications changes, so every command opens on it until then.
 */

/** mint-cli's words for an app it will not hand a request to (`SurfaceCommand.invokeApp`, word for word). */
export const MINT_APP_REFUSALS = {
  signature: "Mint.app failed signature verification.",
  missing: "Mint.app is not installed or could not be located.",
} as const;

/**
 * What stands in the way, as the command's page says it: another edition in Applications (Install Mint Direct), a Mint
 * Direct that is not intact (Reinstall Mint) or no Mint at all (Install Mint).
 */
export type MintAppBlocker = "other-edition" | "untrusted" | "not-found";

const DIRECT_BUNDLE_ID = "com.mint.app";

/** Where mint-cli looks for Mint.app when it is not inside one (`SurfaceCommand.resolveMintAppExecutable`). */
export function mintAppPaths(home = homedir()): string[] {
  return ["/Applications/Mint.app", join(home, "Applications/Mint.app")];
}

/** The app a mint-cli hands its requests to: the one it sits in, else the first Mint.app in Applications. */
export function appForCLI(cliPath: string, paths = mintAppPaths()): string | undefined {
  let real = cliPath;
  try {
    real = realpathSync(cliPath);
  } catch {
    // A path that no longer resolves: Applications decides.
  }
  const inside = /^(.*\.app)\/Contents\/Resources\/mint-cli$/.exec(real);
  if (inside) return inside[1];
  return paths.find((path) => existsSync(path));
}

/** The app's bundle id, from its Info.plist (a few milliseconds), or undefined when it cannot be read. */
export function readBundleID(appPath: string): string | undefined {
  try {
    const id = execFileSync(
      "/usr/bin/plutil",
      ["-extract", "CFBundleIdentifier", "raw", "-o", "-", join(appPath, "Contents/Info.plist")],
      {
        encoding: "utf8",
        timeout: 2_000,
        stdio: ["ignore", "pipe", "ignore"],
      },
    ).trim();
    return id || undefined;
  } catch {
    return undefined;
  }
}

/** The blocker behind one of mint-cli's refusals, or undefined for any other error. */
export function blockerFor(
  message: string | undefined,
  cliPath: string,
  options: { paths?: string[]; bundleID?: (appPath: string) => string | undefined } = {},
): MintAppBlocker | undefined {
  if (message === MINT_APP_REFUSALS.missing) return "not-found";
  if (message !== MINT_APP_REFUSALS.signature) return undefined;
  const app = appForCLI(cliPath, options.paths);
  if (!app) return "not-found";
  // Mint Direct that fails its check is not intact: reinstall it. Anything else named Mint is another edition (App
  // Store, TestFlight, Setapp), which only the person may swap for Mint Direct.
  return (options.bundleID ?? readBundleID)(app) === DIRECT_BUNDLE_ID ? "untrusted" : "other-edition";
}

/**
 * Which apps are in Applications right now: a blocker is kept while this is unchanged. Installing, replacing or
 * removing a Mint.app gives its Info.plist a new inode or ctime, which the person cannot set back.
 */
export function mintAppStamp(paths = mintAppPaths()): string {
  return paths
    .map((path) => {
      try {
        const info = statSync(join(path, "Contents/Info.plist"));
        return `${info.dev}:${info.ino}:${info.ctimeMs}`;
      } catch {
        return "-";
      }
    })
    .join("|");
}

/** A kept blocker, as the commands' shared cache holds it. */
export type HeldBlocker = { status: MintAppBlocker; stamp: string };

/** The kept blocker while Applications is as it was when Mint refused, else undefined. */
export function stillBlocked(held: HeldBlocker | undefined, stamp = mintAppStamp()): MintAppBlocker | undefined {
  return held && held.stamp === stamp ? held.status : undefined;
}

type Listener = (blocker: MintAppBlocker) => void;
const listeners = new Set<Listener>();

/** A command's page listens while it is open (`useMintCLI`); the returned function stops it. */
export function onMintBlocked(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tells every open page; true when one took it (it then shows the blocker's page, so no toast is needed). */
export function reportMintBlocked(blocker: MintAppBlocker): boolean {
  for (const listener of listeners) listener(blocker);
  return listeners.size > 0;
}

/**
 * The words when no page is open to show the blocker (an AI tool's answer). Drafts for Yukun, to her rules: what the
 * person gets and the one step that gets it.
 */
export const BLOCKER_WORDS: Record<MintAppBlocker, string> = {
  "other-edition":
    "These commands work with Mint Direct, and the Mint on this Mac is from the App Store or Setapp. Open Mac Status in Raycast and press ↵ to install Mint Direct.",
  untrusted:
    "Reinstall Mint from DZG Studio and every command works. Open Mac Status in Raycast and press ↵ to reinstall it.",
  "not-found": "Install Mint and every command works. Open Mac Status in Raycast and press ↵ to install it.",
};

/**
 * What a refused request answers. With a page open it is named like an ended look, so usePromise shows no toast of
 * its own ("Failed to fetch latest data") over the page that now says what to do; its words stay for any caller that
 * shows them.
 */
export function blockedError(blocker: MintAppBlocker, pageShowsIt: boolean): Error {
  const error = new Error(BLOCKER_WORDS[blocker]);
  if (pageShowsIt) error.name = "AbortError";
  return error;
}
