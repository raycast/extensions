// What Uninstall App can do from Raycast and what only Mint's window can. Pure apart from a few stats of the rows Mint
// flags, so the tests call it.
import { accessSync, constants, lstatSync } from "node:fs";
import { dirname } from "node:path";
import { isAtLeastVersion, plural } from "./mint-cli";

/** What the disk says about a path, for `needsPassword`. The tests stand in for it. */
export type PathFacts = {
  /** Whether this user may do `mode` (`fs.constants`) on `path`. */
  can: (path: string, mode: number) => boolean;
  /** Owner and mode, the link itself for a symlink; undefined when it cannot be read. */
  stat: (path: string) => { uid: number; mode: number } | undefined;
  /** This user's id. */
  uid: number;
};

const THIS_MAC: PathFacts = {
  can: (path, mode) => {
    try {
      accessSync(path, mode);
      return true;
    } catch {
      return false;
    }
  },
  stat: (path) => {
    try {
      return lstatSync(path, { throwIfNoEntry: false }) ?? undefined;
    } catch {
      return undefined;
    }
  },
  uid: process.geteuid?.() ?? -1,
};

const S_ISVTX = 0o1000;
const S_IFMT = 0o170000;
const S_IFDIR = 0o040000;

/**
 * Whether moving `path` to the Trash needs an administrator, by Mint's own test for its Uninstall page
 * (`UninstallHandoff.needsPassword`, RaycastSurfaceCommand.swift): its folder is not one this user can write and
 * enter, a sticky folder keeps it for another owner, or it is a folder this user cannot write. A folder that cannot be
 * written counts as the password's; a path that cannot be read after that does not, and Mint's run says what happened.
 */
export function needsPassword(path: string, facts: PathFacts = THIS_MAC): boolean {
  const parent = dirname(path);
  if (!facts.can(parent, constants.W_OK | constants.X_OK)) return true;
  const item = facts.stat(path);
  const folder = facts.stat(parent);
  if (!item || !folder) return false;
  if ((folder.mode & S_ISVTX) !== 0 && item.uid !== facts.uid && folder.uid !== facts.uid) return true;
  return (item.mode & S_IFMT) === S_IFDIR && !facts.can(path, constants.W_OK);
}

/**
 * The rows Raycast cannot remove without the Mac password: Mint flags them (`requiresAdmin`) and moving them to the
 * Trash needs an administrator. Mint flags by kind, every app's bundle, launch agents and receipts
 * (`!category.isSafeToDelete`), so Rectangle, installed by its owner, went to Mint (VM walk 12-03 V-U1); only the rows
 * it flags are looked at, never an app's data. A row with no path keeps Mint's flag.
 */
export function passwordItems<T extends { requiresAdmin?: boolean; path?: string }>(
  items: readonly T[],
  needs: (path: string) => boolean = needsPassword,
): T[] {
  return items.filter((item) => item.requiresAdmin && (item.path === undefined || needs(item.path)));
}

/**
 * The confirmation's line for items only an administrator can remove. From Mint 1.2.3 a Raycast uninstall never asks
 * for the password: it leaves those items and lists them, with Open in Mint (2026-11-13). An older Mint still asks.
 */
export function adminCount(
  items: { requiresAdmin?: boolean; path?: string }[],
  version: string | undefined,
  needs: (path: string) => boolean = needsPassword,
): string | undefined {
  const count = passwordItems(items, needs).length;
  if (!count) return undefined;
  if (version && isAtLeastVersion(version, "1.2.3")) {
    return `${plural(count, "item")} ${count === 1 ? "needs" : "need"} your Mac password. Mint keeps ${count === 1 ? "it" : "them"} for you to remove in Mint.`;
  }
  return "macOS may ask for your Mac password.";
}

/**
 * Whether Raycast cannot remove the app itself: its bundle needs the Mac password (an app macOS installed as root, such
 * as GarageBand from the App Store, or any app on an account that cannot write to Applications), and Mint 1.2.3+ never
 * asks for it outside its window. Mint's Uninstall page can, so ↵ opens it there (2026-11-20: a run from Raycast ended
 * "GarageBand was not removed").
 */
export function onlyMintCanUninstall(
  items: { category: string; requiresAdmin?: boolean; path?: string }[],
  version: string | undefined,
  needs: (path: string) => boolean = needsPassword,
): boolean {
  return Boolean(
    version &&
    isAtLeastVersion(version, "1.2.3") &&
    passwordItems(
      items.filter((item) => item.category === "app-bundle"),
      needs,
    ).length,
  );
}

/** Mint's Uninstall page for one app (`mint://uninstall?app=`, Mint 1.2.3), where it asks for the password. */
export function uninstallInMintLink(appPath: string): string {
  return `mint://uninstall?app=${encodeURIComponent(appPath)}`;
}

/** At most this many rows in one link, as Mint reads it (`UninstallDeepLink.maxItems`). */
export const HANDOFF_MAX_ITEMS = 64;

/** A path Mint reads from a link (`UninstallDeepLink.isItemPath`): absolute, no "..", at most 1,024 bytes. */
function isItemPath(path: string): boolean {
  return (
    path.startsWith("/") &&
    Buffer.byteLength(path) > 1 &&
    Buffer.byteLength(path) <= 1024 &&
    !path.split("/").includes("..")
  );
}

/**
 * The hand-off link with the rows the person chose, so Mint's page ticks them (VM walk 12-03 V-U1: the link named the
 * app alone, and the page ticked its usual Caches and Logs, not the app). Mint 1.2.3+ reads `bundle=` and `item=`
 * (`UninstallDeepLink.request`): it ticks the named rows its own look lists that still need the password
 * (`UninstallHandoff.readyPaths`), the app among them only when the link names it. The app first, then the rest, each
 * once, at most 64; a path Mint would not read is left out, and without a bundle id Mint reads the link as it is.
 */
export function withChosenRows(
  link: string,
  bundleIdentifier: string | undefined,
  appPath: string,
  paths: readonly string[],
): string {
  if (!bundleIdentifier || bundleIdentifier.length > 255 || !/^[A-Za-z0-9._-]+$/.test(bundleIdentifier)) return link;
  const rows = [...new Set([appPath, ...paths])].filter(isItemPath).slice(0, HANDOFF_MAX_ITEMS);
  return [
    link,
    `bundle=${encodeURIComponent(bundleIdentifier)}`,
    ...rows.map((row) => `item=${encodeURIComponent(row)}`),
  ].join("&");
}

/**
 * The AppleScript that asks a running app to quit, by its bundle id as an AppleScript string: backslashes and quotes
 * escaped, so an app's Info.plist can only ever name an app, never end the string. No id, no script.
 */
export function quitScript(bundleIdentifier: string | undefined): string | undefined {
  if (!bundleIdentifier) return undefined;
  const id = bundleIdentifier
    .replace(/[\r\n]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');
  return `tell application id "${id}" to quit`;
}
