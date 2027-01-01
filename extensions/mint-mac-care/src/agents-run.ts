// What ↵ and ⌃X do to an AI tool's rows (2026-12-24): Safe to clean deleted, Yours to the Trash, and what this page put
// in the Trash deleted from it. The rows are Mint's last Scan's; right before anything goes `disk.saved` lists them again,
// so a row that is in use, changed groups or went since is never sent, and `disk.clean` checks each once more. Without
// React, for the tests.

import { lstatSync } from "node:fs";
import { homedir } from "node:os";
import { rowFacts } from "./agents-rows";
import type { AgentFile, ScanRow } from "./agents-rows";
import type { DiskRun, RunOutcome } from "./disk-run";
import { runningClean, sendClean } from "./free-disk-steps";
import type { Verify } from "./free-disk-steps";
import { formatCompact, runMintSurface } from "./mint-cli";
import { COULD_NOT_FINISH } from "./mint-model";
import type { DiskScan } from "./mint-panes";
import type { FileIdentity, TrashItem, TrashRemoval, TrashScan } from "./mint-parity";
import { lastScanStamp } from "./mint-saved";
import { keepDiskRun, keepSaved, readKeptSaved, runAnswerFile } from "./recent-store";
import { newProgressToken } from "./use-progress";

/** `disk.saved`: Mint's last Scan, each row as the Disk page has it now. None past the Scan's day. */
export type SavedScan = { available?: boolean; sessionID?: string; sections?: DiskScan["sections"] } & Record<
  string,
  unknown
>;
/** What Mint says of a row now: where it is listed, its facts as sentences, and why it cannot go. */
export type RowSaid = { way: ScanRow["way"]; facts: string; blocked?: string };

const WAYS: Record<string, RowSaid["way"]> = {
  rebuildable: "safeToClean",
  leftovers: "safeToClean",
  clutter: "yours",
  compressible: "yours",
};

export function saidOf(answer: Pick<SavedScan, "sections"> | undefined): Map<string, RowSaid> {
  const said = new Map<string, RowSaid>();
  for (const section of answer?.sections ?? [])
    for (const item of section.items)
      said.set(item.id, {
        way: WAYS[item.group ?? ""] ?? "keep",
        facts: rowFacts(item.label),
        ...(item.blockedReason?.trim() ? { blocked: item.blockedReason.trim() } : {}),
      });
  return said;
}

/** Mint's words for the rows of the Scan that is there now, when a command already asked for them. */
export function keptSaid(): Map<string, RowSaid> {
  const said = saidOf(readKeptSaved<SavedScan>(lastScanStamp()));
  // Kept words are true of the row; what was in use then may not be now.
  for (const row of said.values()) delete row.blocked;
  return said;
}

/** Mint's last Scan asked now (about two seconds); its session is this answer's own. */
export async function askSaved(cli: string, options: { signal?: AbortSignal; verify?: Verify } = {}) {
  const stamp = lastScanStamp();
  const answer = await runMintSurface<SavedScan>(cli, { action: "disk.saved" }, 60_000, options.signal, options.verify);
  // Free Disk's own answer for the same Scan has Keep's rows too: it stays.
  if (!readKeptSaved<SavedScan>(stamp)?.keep) keepSaved(stamp, answer);
  return answer;
}

/**
 * scan: Mint's Scan is past its day · going: a clean is still running · kept: none of them can go now (`reason`:
 * Mint's, none when they went or changed since the Scan) · ran: Mint answered, `sent` the rows it was asked to take.
 */
export type ClearEnd =
  | { status: "scan" }
  | { status: "going" }
  | { status: "kept"; reason?: string }
  | { status: "ran"; outcome: RunOutcome; sent: AgentFile[] };

export async function clearFiles(input: {
  cli: string;
  files: AgentFile[];
  /** clean: deleted (Safe to clean) · trash: moved to the Trash (Yours). */
  how: "clean" | "trash";
  /** The rows are on their way: `token` names the run's progress file. */
  begun: (token: string, sent: AgentFile[]) => void;
  /** What Mint said of every row, as it was asked. */
  said?: (rows: Map<string, RowSaid>) => void;
  verify?: Verify;
}): Promise<ClearEnd> {
  const { cli, how, verify } = input;
  if (runningClean()) return { status: "going" };
  const answer = await askSaved(cli, { verify });
  if (answer.available === false || !answer.sessionID) return { status: "scan" };
  const said = saidOf(answer);
  input.said?.(said);
  const way = how === "clean" ? "safeToClean" : "yours";
  const sent = input.files
    .filter((file) => {
      const row = file.id === undefined || file.kind === "pictures" ? undefined : said.get(file.id);
      return row?.way === way && !row.blocked;
    })
    // Read while it is still where it was: afterwards only the Trash knows what it is called.
    .map((file) => (how === "trash" ? { ...file, identity: identityOf(file.path) } : file));
  if (!sent.length) {
    const reason = input.files.map((file) => said.get(file.id ?? "")?.blocked).find(Boolean);
    return { status: "kept", ...(reason ? { reason } : {}) };
  }
  if (runningClean()) return { status: "going" };
  const token = newProgressToken();
  const permanent = how === "clean";
  const record: DiskRun = {
    token,
    key: way,
    verb: permanent ? "Deleting" : "Moving to the Trash",
    rows: sent.map((file) => ({ id: file.id!, path: file.path, bytes: file.bytes })),
    permanent,
    startedAt: Date.now(),
    sessionID: answer.sessionID,
    answerFile: runAnswerFile(token),
  };
  // Kept before it is sent: Free Disk's next opening follows it when this page has gone.
  keepDiskRun(record);
  input.begun(token, sent);
  const outcome = await sendClean(
    cli,
    record,
    {
      action: "disk.clean",
      sessionID: answer.sessionID,
      itemIDs: record.rows.map((row) => row.id),
      confirmed: true,
      permanent,
      progressToken: token,
    },
    { verify },
  );
  return { status: "ran", outcome, sent };
}

/**
 * What a run on this page says at its end. One that took nothing and was told why did not finish, as in Get Back Space:
 * "0 B in the Trash" stood over Mint's reason for keeping both files (the VM walk of 2027-01-01).
 */
export function endedTitle(how: "optimize" | "clean" | "trash", bytes: number, problem?: string): string {
  if (bytes <= 0 && problem) return COULD_NOT_FINISH;
  if (how === "optimize")
    return bytes > 0 ? `${formatCompact(bytes)} back · nothing deleted` : "Nothing more to get back";
  return how === "clean" ? `${formatCompact(bytes)} back` : `${formatCompact(bytes)} in the Trash`;
}

/** What tells a file from every other, its name aside. None for one that is gone, or whose numbers are not exact here. */
export function identityOf(path: string): FileIdentity | undefined {
  try {
    const { dev, ino } = lstatSync(path);
    return Number.isSafeInteger(dev) && Number.isSafeInteger(ino) ? { device: dev, inode: ino } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The Trash's own entries for what this page moved there: the very same files, never one that looks like them. Names
 * and sizes do not say it: an older "app" stays "app" and the one just moved becomes "app 14.32.05" (Raycast's review
 * of #36375). What cannot be told for certain is left in the Trash.
 */
export function inTrash(items: TrashItem[], files: AgentFile[]): Array<{ item: TrashItem; file: AgentFile }> {
  return files.flatMap((file) => {
    const { identity } = file;
    if (!identity) return [];
    const same = items.filter(
      (item) => item.identity?.device === identity.device && item.identity.inode === identity.inode,
    );
    return same.length === 1 ? [{ item: same[0], file }] : [];
  });
}

/** What the Trash holds now of `files`, which this page moved there. */
export async function lookInTrash(cli: string, files: AgentFile[], verify?: Verify) {
  const scan = await runMintSurface<TrashScan>(cli, { action: "disk.trash.scan" }, 5 * 60_000, undefined, verify);
  return { sessionID: scan.sessionID, complete: scan.complete, found: inTrash(scan.items ?? [], files) };
}

/**
 * Which of `asked` are deleted for certain. Mint counts what it removed and what it kept, and names what it kept: only
 * when both counts are the names' own is an entry it did not name gone. Otherwise all of them stay on the page, and the
 * next look in the Trash says what is there.
 */
export function removedFromTrash<T extends { item: TrashItem }>(asked: T[], answer: TrashRemoval): T[] {
  const named = new Set((answer.failures ?? []).map((failure) => failure.name));
  const gone = asked.filter(({ item }) => !named.has(item.name));
  const kept = asked.length - gone.length;
  const counted =
    answer.removedCount === gone.length &&
    (answer.failedCount ?? 0) === kept &&
    (answer.partiallyRemovedCount ?? 0) <= kept;
  return counted ? gone : [];
}

/** What the toast says of it: the space that came back, and how many are still there. */
export function removalEnded(answer: TrashRemoval): string {
  const back = `${formatCompact(answer.physicallyReclaimedBytes ?? answer.processedBytes ?? 0)} back`;
  const left = Math.max(answer.failedCount ?? 0, answer.failures?.length ?? 0);
  if (!left) return back;
  return answer.removedCount ? `${back} · ${left} left in the Trash` : `${left} left in the Trash`;
}

export const trashFolder = (): string => `${homedir()}/.Trash`;
