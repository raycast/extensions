/**
 * `brew cleanup` on disk: plan a run, see what it really removed, and find the
 * old versions it would fail to delete. Reading brew's output is in
 * `cleanup-output.ts`.
 */

import { constants, lstatSync, readdirSync, type Stats } from "node:fs";
import { access, lstat, readdir, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { DRY_RUN_ENV } from "./dry-run";
import { shellQuote } from "./helpers";
import { kegParts, type CleanupItem, type CleanupOutput, type Roots } from "./cleanup-output";

/** An old version the current user can't delete. */
export interface BlockedKeg {
  path: string;
  name: string;
  version: string;
  /** The first folder inside it that refuses the delete. */
  folder: string;
  ownedByRoot: boolean;
  /** `brew services` run with sudo marks what it takes over with the sticky bit. */
  fromRootService: boolean;
  /** `Cellar/<name>` itself refuses the delete, whatever the version's own folders allow. */
  rackBlocked?: true;
  /** In use until now, so `brew cleanup <name>` would not remove it; only a full run does. */
  dependency?: true;
  size?: string;
}

/** Tells one file or folder from another at the same path: brew recreates some caches. */
function identify(path: string): string | undefined {
  try {
    const { ino, birthtimeMs } = lstatSync(path); // not stat, which calls a broken link missing
    return `${ino}:${birthtimeMs}`;
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException;
    return code === "ENOENT" || code === "ENOTDIR" ? undefined : "unreadable";
  }
}

/** What has to disappear for an item to count as removed. */
function itemPaths(item: CleanupItem, roots: Roots): string[] {
  if (item.kind !== "dependency") return item.path ? [item.path] : [];
  // Its versions, because brew leaves the folder above them if anything else is in it.
  const rack = join(roots.cellar, item.name);
  try {
    return readdirSync(rack, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => join(rack, entry.name));
  } catch {
    return [];
  }
}

/** Item id → the paths it had on disk, and which files they were. */
export type CleanupSnapshot = Map<string, Map<string, string>>;

/** Taken just before a run. Leaves out anything already gone, which the run can't remove. */
export function snapshotCleanup(items: CleanupItem[], roots: Roots): CleanupSnapshot {
  const snapshot: CleanupSnapshot = new Map();
  for (const item of items) {
    const found = new Map<string, string>();
    for (const path of itemPaths(item, roots)) {
      const identity = identify(path);
      if (identity) found.set(path, identity);
    }
    if (found.size > 0) snapshot.set(item.id, found);
  }
  return snapshot;
}

/**
 * What a finished run really did. The disk decides, because brew prints
 * "Removing" BEFORE it tries and some failures after that are silent. Being gone
 * is not enough either: something else may have removed it, so the run only gets
 * credit for what it named, or for the kinds it never names.
 */
export function settleCleanup(
  expected: CleanupItem[],
  before: CleanupSnapshot,
  output: CleanupOutput,
): { removed: CleanupItem[]; failed: CleanupItem[] } {
  const removed: CleanupItem[] = [];
  const failed: CleanupItem[] = [];
  const announced = new Map(output.items.map((item) => [item.id, item]));
  // These have sections of their own.
  const reported = new Set([...output.denied, ...output.skipped.map((skip) => skip.path)]);

  for (const item of new Map([...expected, ...output.items].map((each) => [each.id, each])).values()) {
    if (reported.has(item.id)) continue;
    const named = announced.has(item.id);
    if (!named && !item.unnamed) continue; // brew left it alone this time, or something else removed it
    if (item.pruned) {
      const warned = output.failedPaths.some((path) => path === item.path || path.startsWith(`${item.path}/`));
      (warned ? failed : removed).push(item);
      continue;
    }
    const known = before.get(item.id);
    const survives = known
      ? [...known].some(([path, identity]) => identify(path) === identity)
      : named && item.path !== undefined && identify(item.path) !== undefined;
    if (survives) failed.push(item);
    else if (named || known) removed.push(item);
  }
  return { removed, failed };
}

/**
 * What a full run will remove. A blocked formula sits the run out: brew would
 * otherwise delete the files it can and leave the old version half gone. Brew
 * exempts by formula, so its other old versions stay too. Downloads do not.
 */
export function planCleanup(items: CleanupItem[], blocked: BlockedKeg[]): { items: CleanupItem[]; bytes: number } {
  const names = new Set(blocked.map((keg) => keg.name));
  const planned = items.filter(
    (item) => !((item.kind === "keg" || item.kind === "dependency") && names.has(item.name)),
  );
  return { items: planned, bytes: planned.reduce((sum, item) => sum + item.bytes, 0) };
}

const hasOwnRow = (item: CleanupItem, blocked: BlockedKeg[]): boolean =>
  blocked.some(
    (keg) => keg.path === item.id || (item.kind === "dependency" && keg.dependency && keg.name === item.name),
  );

/** What `planCleanup` leaves out only because another version of the same formula is blocked. */
export function heldBack(items: CleanupItem[], blocked: BlockedKeg[]): CleanupItem[] {
  const planned = new Set(planCleanup(items, blocked).items);
  return items.filter((item) => !planned.has(item) && !hasOwnRow(item, blocked));
}

/**
 * Environment for a cleanup that leaves `exempt` formulae alone. Keeps whatever
 * the user already exempts. A value in a `brew.env` file still wins over this.
 */
export function cleanupEnv(exempt: string[], existing = process.env.HOMEBREW_NO_CLEANUP_FORMULAE): NodeJS.ProcessEnv {
  const names = new Set([...(existing?.split(",") ?? []), ...exempt].filter(Boolean));
  return {
    ...DRY_RUN_ENV,
    ...(names.size > 0 && { HOMEBREW_NO_CLEANUP_FORMULAE: [...names].join(",") }),
  };
}

/** Exactly `<cellar>/<name>/<version>`: the only path a fix may touch. */
export const isCellarKeg = (path: string, cellar: string): boolean => kegParts(path, cellar) !== undefined;

/**
 * What has to be fixed along with `keg`. `brew cleanup <name>` goes through every
 * old version of the formula, and would leave another blocked one half deleted.
 */
export const fixGroup = (keg: BlockedKeg, blocked: BlockedKeg[]): BlockedKeg[] => [
  keg,
  ...blocked.filter((other) => other !== keg && other.name === keg.name && other.dependency === keg.dependency),
];

/** Without the versions that are gone, say because an earlier try removed them: `chown` fails on a missing path. */
export const stillInstalled = (kegs: BlockedKeg[]): BlockedKeg[] =>
  kegs.filter((keg) => identify(keg.path) !== undefined);

/**
 * Give a `fixGroup` back to the user, then let brew remove it if these are old
 * versions. Refuses any path that is not a single keg, because it ends up in
 * `sudo chown -R`. `brew` is a full path: a terminal may find a different
 * Homebrew first, on a Mac that has both the Intel and Apple silicon ones.
 *
 * The folder above is never fixed with `-R`: it also holds the version in use.
 */
export function fixCommands(
  kegs: BlockedKeg[],
  username: string,
  cellar: string,
  brew: string,
  sudo = "sudo",
): string[] {
  const stray = kegs.find((keg) => !isCellarKeg(keg.path, cellar));
  if (stray || kegs.length === 0) throw new Error(`Not an installed version: ${stray?.path}`);
  const paths = kegs.map((keg) => shellQuote(keg.path)).join(" ");
  const user = shellQuote(username);
  const rack = kegs.some((keg) => keg.rackBlocked) && shellQuote(dirname(kegs[0].path));
  // chown alone leaves a folder you already own read-only (mode 0555); chmod needs no sudo once it is yours.
  const fix = [
    rack && `${sudo} chown ${user} ${rack}`,
    `${sudo} chown -R ${user} ${paths}`,
    rack && `chmod u+rwX ${rack}`,
    `chmod -R u+rwX ${paths}`,
  ]
    .filter(Boolean)
    .join(" && ");
  return kegs[0].dependency ? [fix] : [fix, `${shellQuote(brew)} cleanup ${shellQuote(kegs[0].name)}`];
}

/** Every version in `items` that brew would fail to delete, which it only discovers halfway through. */
export async function findBlocked(items: CleanupItem[], roots: Roots): Promise<BlockedKeg[]> {
  const blocked = new Map<string, BlockedKeg>();
  // Old versions last, so one that is also part of an unused dependency keeps the fix that removes it.
  for (const kind of ["dependency", "keg"]) {
    for (const item of items.filter((each) => each.kind === kind)) {
      for (const path of itemPaths(item, roots)) {
        const keg = await inspectKeg(path);
        if (keg) blocked.set(path, kind === "keg" ? { ...keg, size: item.size } : { ...keg, dependency: true });
      }
    }
  }
  return [...blocked.values()];
}

/**
 * Find the folder that would stop brew deleting this keg, if there is one.
 *
 * Deleting a file needs write access to its FOLDER, and in a folder with the
 * sticky bit also ownership, so only folders are checked. That includes the one
 * above: brew would empty the version's folder and then fail to remove it.
 */
export async function inspectKeg(path: string): Promise<BlockedKeg | undefined> {
  if (identify(path) === undefined) return undefined; // gone already
  const rack = await inspectFolders(path, dirname(path), false);
  const inside = await inspectFolders(path, path, true);
  return rack ? { ...(inside ?? rack), rackBlocked: true } : inside;
}

async function inspectFolders(path: string, from: string, nested: boolean): Promise<BlockedKeg | undefined> {
  const uid = process.getuid?.();
  const pending = [from];
  for (let folder = pending.pop(); folder !== undefined; folder = pending.pop()) {
    let stats: Stats;
    try {
      stats = await lstat(folder);
    } catch {
      continue; // gone already
    }
    if (!stats.isDirectory()) continue;

    const blocked = (): BlockedKeg => ({
      path,
      name: basename(dirname(path)),
      version: basename(path),
      folder: folder as string,
      ownedByRoot: stats.uid === 0,
      fromRootService: stats.uid === 0 && (stats.mode & 0o1000) !== 0,
    });
    if ((stats.mode & 0o1000) !== 0 && stats.uid !== uid) return blocked();
    try {
      await access(folder, constants.R_OK | constants.W_OK | constants.X_OK);
    } catch {
      return blocked();
    }
    if (!nested) return undefined;
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) pending.push(join(folder, entry.name));
    }
  }
  return undefined;
}

/**
 * The tap a version was installed from, from its INSTALL_RECEIPT.json. A Cellar
 * folder name has none, and a bare name resolves to homebrew/core first.
 */
export async function kegTap(path: string): Promise<string | undefined> {
  try {
    const tap = JSON.parse(await readFile(join(path, "INSTALL_RECEIPT.json"), "utf8"))?.source?.tap;
    return typeof tap === "string" ? tap : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Why `brew cleanup <name>` should not run, given what its own dry run lists.
 * The name can resolve to another formula (a rename), so this reads what brew
 * would remove, not the row it was started from.
 */
export function singleCleanupProblem(
  items: CleanupItem[],
  blocked: BlockedKeg[],
  skips: string[],
  name: string,
): string | undefined {
  if (items.length === 0) return `Homebrew won't clean up ${name} on its own. Clean up everything instead.`;
  const blockedPaths = new Set(blocked.map((keg) => keg.path));
  const stuck = items.find((item) => item.path && blockedPaths.has(item.path));
  if (stuck) return `Fix the permissions of ${[stuck.name, stuck.version].filter(Boolean).join(" ")} first.`;
  const skipped = items.find((item) => skips.includes(item.name));
  if (skipped) return `This would clean up ${skipped.name}, which you skip.`;
  return undefined;
}
