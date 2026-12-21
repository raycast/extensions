// Which apps Uninstall App lists, and which it may hand to Mint. Pure apart from one stat per path, so the tests call
// it with a temporary folder standing in for /Applications.
//
// Yukun, 2026-11-23: "我已经删了 Clipbara 的 app，然后回到列表里竟然还有它，用户就会以为没有删掉，但实际再删的话就会报错。"
// Mint's window removed Clipbara (Open in Mint); Raycast's command was still open with its earlier list and look, so
// the row stayed, and ↵ sent Mint a link to a bundle that was gone.
import { statSync } from "node:fs";
import { uninstallInMintLink } from "./uninstall-rules";

/** Whether something is at `path`. */
export type Exists = (path: string) => boolean;

/**
 * Whether the app's bundle is still at its path. Only "no such file" counts as gone: a path this process cannot read
 * (a permission, a slow volume) keeps its row, since Mint listed it.
 */
export function onDisk(path: string): boolean {
  try {
    return statSync(path, { throwIfNoEntry: false }) !== undefined;
  } catch {
    return true;
  }
}

/**
 * The rows the list draws from Mint's `apps.list` answer, new or kept from the last opening: every app still at its
 * path, and the apps whose bundle went in this opening while leftovers stayed (`stayed`, by id). One stat per app,
 * once per answer.
 */
export function listedApps<T extends { id: string; path: string }>(
  items: readonly T[],
  stayed: Readonly<Record<string, unknown>> = {},
  exists: Exists = onDisk,
): T[] {
  return items.filter((app) => app.id in stayed || exists(app.path));
}

/** Mint's Uninstall page for an app still at its path. Nothing for one that is gone: Mint is never handed it. */
export function handOffLink(appPath: string, exists: Exists = onDisk): string | undefined {
  return exists(appPath) ? uninstallInMintLink(appPath) : undefined;
}

/**
 * How long an app handed to Mint's window is watched: Mint holds its review 15 minutes, and the person may take a
 * while with the password. Raycast closing the command ends the watch sooner; the next opening reads the folders anew.
 */
export const HANDOFF_WATCH_MS = 15 * 60_000;
/** One stat per handed-off app this often: the row goes within this long of Mint removing the app. */
export const HANDOFF_CHECK_MS = 1_500;

/** Apps handed to Mint, by bundle path, with when. */
export type HandOffs = Readonly<Record<string, number>>;

/**
 * Which handed-off apps Mint has removed (`gone`: drop the row, show the last uninstall) and which the list stops
 * watching with the app still there (`stale`: Mint was cancelled, or it kept the app; its look is taken again).
 */
export function settleHandOffs(
  handed: HandOffs,
  now: number,
  exists: Exists = onDisk,
): { gone: string[]; stale: string[] } {
  const gone: string[] = [];
  const stale: string[] = [];
  for (const [path, since] of Object.entries(handed)) {
    if (!exists(path)) gone.push(path);
    else if (!(now - since >= 0 && now - since < HANDOFF_WATCH_MS)) stale.push(path);
  }
  return { gone, stale };
}

/**
 * The hand-off an opening goes on watching: the last uninstall, recorded when it was handed to Mint (or started here)
 * and not seen to finish, while it is recent and its app is still at its path.
 */
export function handOffToResume(
  last: { at: number; data: { path: string; done?: boolean } } | undefined,
  now: number,
  exists: Exists = onDisk,
): Record<string, number> {
  if (!last || last.data.done || !last.data.path) return {};
  const age = now - last.at;
  return age >= 0 && age < HANDOFF_WATCH_MS && exists(last.data.path) ? { [last.data.path]: last.at } : {};
}
