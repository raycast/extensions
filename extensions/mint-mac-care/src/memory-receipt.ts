/**
 * What Free Memory's receipt says after a quit (DZG-912, VM walk 12-03 V-F2).
 *
 * In the walk Slack and VLC were chosen; Slack quit, VLC stayed open (its own question was up), and the receipt read
 * "143 MB freed" with no word about VLC. Mint answers by name: who quit, who was asked and stayed open
 * (`survivedNames`), who is on the Ignore list. Everything chosen that did not quit is still running, whatever the
 * reason (left open, came straight back, left alone by Mint): the receipt names it. Only an app Mint reports as left
 * open after the quit request gets the next step, since that one is usually asking something. The figure freed is
 * Mint's own, which counts only the apps that quit (`MemoryManager.release`: at most their footprints).
 */

import { formatCompact } from "./mint-cli";
import { textWidth } from "./mint-visuals";

/** Mint's answer to `memory.release` (`RaycastSurfaceCommand.releaseMemory`). Lists may be missing from older Mints. */
export type MemoryRelease = {
  requestedNames?: string[];
  quitNames?: string[];
  survivedNames?: string[];
  freedBytes?: number;
  handlingReviewBlockedNames?: string[];
};

/** A chosen app, as the request names it. */
export type ReleasedApp = { id: string; name: string };

export type MemoryReceipt = {
  /** Freed, as Mint measured it for the apps that quit; 0 when none did. */
  bytes: number;
  /** How many chosen apps quit. */
  quit: number;
  /** The rows to strike: an app quit when Mint names every chosen app of its name as quit. */
  quitIDs: string[];
  /** Chosen apps still running after the quit, by name, in the order chosen. */
  stillOpen: string[];
  /** The rows to mark still open: every chosen app of its name is still open (none when which one cannot be told). */
  stillOpenIDs: string[];
  /** Those Mint asked to quit and found still open: usually asking something. */
  asking: string[];
  /** Chosen apps Mint left for the Ignore list. */
  ignored: number;
};

/** The picture lists this many apps still open, then one line for the rest. */
export const STILL_OPEN_ROWS = 6;

/** Asks Mint to quit exactly the chosen apps, and nothing else. */
export function releaseRequest(sessionID: string, apps: ReleasedApp[], advanced: boolean) {
  return {
    action: "memory.release",
    sessionID,
    itemIDs: apps.map((app) => app.id),
    allowAdvanced: advanced,
    confirmed: true,
  };
}

/** Takes one of each name in `names` out of `pool`; returns what was taken, in `names`' order. */
function take(pool: string[], names: string[]): string[] {
  const left = [...pool];
  const taken: string[] = [];
  for (const name of names) {
    const index = left.indexOf(name);
    if (index === -1) continue;
    left.splice(index, 1);
    taken.push(name);
  }
  return taken;
}

/** `names` without one of each name in `minus`. */
function without(names: string[], minus: string[]): string[] {
  const left = [...names];
  for (const name of minus) {
    const index = left.indexOf(name);
    if (index !== -1) left.splice(index, 1);
  }
  return left;
}

export function memoryReceipt(apps: ReleasedApp[], result: MemoryRelease): MemoryReceipt {
  const chosen = apps.map((app) => app.name);
  const quitNames = Array.isArray(result.quitNames) ? result.quitNames : [];
  const survived = Array.isArray(result.survivedNames) ? result.survivedNames : [];
  const blocked = Array.isArray(result.handlingReviewBlockedNames) ? result.handlingReviewBlockedNames : [];
  // Only chosen apps count, so an answer can never make an app the person did not choose read as quit.
  const quit = take(chosen, quitNames);
  const ignored = take(without(chosen, quit), blocked);
  const stillOpen = without(without(chosen, quit), ignored);
  const asking = take(survived, stillOpen);
  // Apps that share a name are struck only when the answer names all of them; otherwise none is, since which one
  // quit cannot be told.
  const count = (names: string[], name: string) => names.filter((other) => other === name).length;
  const quitIDs = apps.filter((app) => count(quit, app.name) >= count(chosen, app.name)).map((app) => app.id);
  const stillOpenIDs = apps.filter((app) => count(stillOpen, app.name) >= count(chosen, app.name)).map((app) => app.id);
  const freed = typeof result.freedBytes === "number" && Number.isFinite(result.freedBytes) ? result.freedBytes : 0;
  return {
    bytes: quit.length > 0 ? Math.max(0, freed) : 0,
    quit: quit.length,
    quitIDs,
    stillOpen,
    stillOpenIDs,
    asking,
    ignored: ignored.length,
  };
}

/** "Still open: VLC", "Still open: VLC, Zoom", "Still open: VLC, Zoom +3"; nothing when every chosen app quit. */
export function stillOpenLine(receipt: MemoryReceipt): string | undefined {
  const names = receipt.stillOpen;
  if (names.length === 0) return undefined;
  const more = names.length > 2 ? ` +${names.length - 2}` : "";
  return `Still open: ${names.slice(0, 2).join(", ")}${more}`;
}

/**
 * Free Memory's list column, as the third walk measured it (VM walk 3 12-03 W3-O4, `evidence/walk/T2-d/q4.txt`; Raycast
 * 2.15, the normal 750 pt window with the detail pane): a row's title starts at x 187, its first accessory 27 pt after
 * the title, and accessories end at x 406; what goes past is cut ("183 MB freed" then "Still open: Draft N…"). Raycast
 * draws both at 13 pt, which `textWidth` follows to within 3 pt (a little over, never under).
 */
export const LIST_ROW_TEXT = 406 - 187;
const ACCESSORY_GAP = 27;
const LIST_TEXT_PT = 13;

/**
 * The first row after a quit: its title (the figure freed) and what it says of the chosen apps still open, whole in the
 * list column. "Still open: VLC" when it fits beside the figure; otherwise their number ("1 still open"), and each app's
 * own row says "Still open" beside its name.
 */
export function receiptRow(receipt: MemoryReceipt): { title: string; stillOpen?: string } {
  const title = `${formatCompact(receipt.bytes)} freed`;
  const line = stillOpenLine(receipt);
  if (!line) return { title };
  const room = LIST_ROW_TEXT - textWidth(title, LIST_TEXT_PT) - ACCESSORY_GAP;
  return {
    title,
    stillOpen:
      textWidth(line, LIST_TEXT_PT) <= room ? line : `${receipt.stillOpen.length.toLocaleString("en-US")} still open`,
  };
}

/**
 * What to do about an app still open after it was asked to quit; nothing for the others. It names no app: the line
 * above it does, and the picture draws it on one line (10.5 pt mono, `listSVG`'s `more`) that a long name would cut.
 */
export function stillOpenNextStep(receipt: MemoryReceipt): string | undefined {
  if (receipt.asking.length === 0) return undefined;
  if (receipt.asking.length === 1) return "It may have a question for you. Switch to it, then quit again.";
  // Yukun, 2026-12-03 (FM11, "Yes, use it"): the approved plural with ", then" was 422.7 pt, past the 420 pt line.
  return "They may have a question for you. Switch to each and quit again.";
}

/** The receipt picture's rows: each app still open, at most `STILL_OPEN_ROWS`, then one row for the rest. */
export function stillOpenRows(receipt: MemoryReceipt): { title: string; value: string }[] {
  const rows = receipt.stillOpen.slice(0, STILL_OPEN_ROWS).map((name) => ({ title: name, value: "Still open" }));
  const rest = receipt.stillOpen.length - rows.length;
  if (rest > 0) rows.push({ title: `${rest} more`, value: "Still open" });
  return rows;
}

/** A quit Free Memory sent, kept until its answer is shown: the apps chosen, with their sizes, and when. */
export type PendingQuit = { at: number; apps: Array<{ name: string; size: number }> };

/** How long a quit whose answer was not seen is told at the next opening. */
export const PENDING_QUIT_MS = 10 * 60_000;

/**
 * What a quit sent before Free Memory closed gave back, read at the next opening from Mint's fresh look (VM walk 8
 * 12-19 L2: ImageOptim quit after Esc and nothing ever said so; Raycast unloads a view command on Esc, so the quit's
 * own answer is never read). An app of a chosen name no longer running quit; the figure is what those apps held when
 * chosen. None when none quit, or the quit is older than `PENDING_QUIT_MS`.
 */
export function receiptSinceQuit(
  pending: PendingQuit | undefined,
  running: Array<{ name: string }>,
  now: number,
): MemoryReceipt | undefined {
  if (!pending || !(now - pending.at >= 0 && now - pending.at < PENDING_QUIT_MS)) return undefined;
  const left = running.map((app) => app.name);
  const quit = pending.apps.filter((app) => {
    const index = left.indexOf(app.name);
    if (index === -1) return true;
    left.splice(index, 1);
    return false;
  });
  if (quit.length === 0) return undefined;
  return {
    bytes: quit.reduce((sum, app) => sum + (Number.isFinite(app.size) ? Math.max(0, app.size) : 0), 0),
    quit: quit.length,
    quitIDs: [],
    stillOpen: [],
    stillOpenIDs: [],
    asking: [],
    ignored: 0,
  };
}
