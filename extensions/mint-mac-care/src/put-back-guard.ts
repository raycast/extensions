// Mint History's pure parts: one Put It Back at a time (review 12-03 C-F18), the size each disk row shows
// (VM walk 12-03 V-H1), what stands above the rows while "Can be put back" is read (VM walk 4, 12-03, O-1), and the
// words of a failed history read (VM walk 5, 12-03, F3).
// No Raycast import, so node can test them.
import { STATUS_WORDS, readPhase } from "./mint-model";
import { historyRows } from "./mint-parity";
import type { HistoryAnswer, HistoryRow } from "./mint-parity";
import type { UndoBatch } from "./mint-panes";

/** The `undo.list` read as `usePromise` holds it: its answer, whether it is still out, and how it failed. */
export type PutBackRead = { data?: { items: UndoBatch[] }; error?: Error; isLoading: boolean };

/**
 * What stands at the top of Mint History, above the runs Mint did:
 * - `reading`: the reading row ("Reading what Mint did…") while `undo.list` is out and has never answered;
 * - `failed`: the "Can be put back" section with one row, Mint's own words (or, for a read that ran out of time, the
 *   approved "Your Mac is busy right now. Try again in a moment."), and Retry;
 * - `runs`: the "Can be put back" section (kept while a re-read is out);
 * - `nothing`: Mint answered and nothing can be put back.
 *
 * VM walk 4 (12-03, O-1): "Everything Mint did" is drawn at once from the last answer, and "Can be put back" comes only
 * from a fresh `undo.list` (a kept one could offer a run already put back). With Mint quit a fresh read took 20 to 27 s,
 * and the screen read 0 to 6 s after opening was a whole-looking list with no section and nothing to say one was coming.
 * A read that failed dropped the section in silence: `usePromise` keeps no answer after an error.
 */
export type PutBackTop =
  { show: "reading" } | { show: "failed"; text: string } | { show: "runs" } | { show: "nothing" };

export function putBackTop(read: PutBackRead, timedOut: boolean): PutBackTop {
  const phase = readPhase(read);
  if (phase === "asking") return { show: "reading" };
  if (phase === "failed") {
    const said = read.error?.message?.trim();
    return { show: "failed", text: timedOut || !said ? STATUS_WORDS.busy : said };
  }
  return read.data?.items.length ? { show: "runs" } : { show: "nothing" };
}

/** I21 (`output/raycast-release-2026-12/WORDS-FOR-YUKUN.md`) and MintBusy's heading: Mint did not answer in time. */
export const NO_ANSWER_IN_TIME = "Mint didn't answer in time";

/** What Mint History says when `history.list` failed: a heading and its line. */
export type HistoryFailure = { title: string; text: string };

/**
 * History's own words for a failed `history.list`, on its page and its toast (VM walk 5, 12-03, F3: the toast read
 * Raycast's "Failed to fetch latest data"). A read that ran out of time, or that mint-cli could not finish checking
 * (its words are the approved line, `SurfaceCommand.couldNotCheckMessage`), takes I21 and that line; any other failure
 * keeps "Mint could not read its history" and Mint's own words.
 */
export function historyFailure(error: Error, timedOut: boolean): HistoryFailure {
  return readFailure(error, timedOut, HISTORY_COULD_NOT);
}

/** History's heading for a `history.list` Mint refused. */
export const HISTORY_COULD_NOT = "Mint could not read its history";

/**
 * A read's words when it failed (History's rule, round 12; Mac Status's reads too, round 15, VM walk 6 F4): I21 and the
 * approved line when it ran out of time or mint-cli could not finish checking Mint, else `couldNot` and Mint's words.
 */
export function readFailure(error: Error, timedOut: boolean, couldNot: string): HistoryFailure {
  const said = error.message?.trim();
  // The busy line inside another command's words too (`readStatus`: "Mint did not report the disk (…)").
  if (timedOut || !said || said.includes(STATUS_WORDS.busy)) {
    return { title: NO_ANSWER_IN_TIME, text: STATUS_WORDS.busy };
  }
  return { title: couldNot, text: said };
}

/**
 * `run` refuses (false) while another run is in flight, so a double ↵ sends one `undo.execute`, never two. It
 * returns true when `work` finished; a failure frees the guard and then rejects, so the caller says why. `onChange`
 * is told when a run starts (true) and ends (false), to hide the action while one runs.
 */
export function putBackGuard(onChange: (busy: boolean) => void = () => {}) {
  let busy = false;
  return {
    async run(work: () => Promise<unknown>): Promise<boolean> {
      if (busy) return false;
      busy = true;
      onChange(true);
      try {
        await work();
        return true;
      } finally {
        busy = false;
        onChange(false);
      }
    },
  };
}

/** A disk run as Mint's `history.list` sends it (`ActionHistoryStore.DiskCleanRecord`), with the two sizes it moved. */
type MintDiskRecord = NonNullable<HistoryAnswer["disk"]>[number] & {
  movedToTrashBytes?: number;
  permanentlyDeletedBytes?: number;
};

/**
 * Every row Mint History draws, newest first. A disk row shows the size of what that run moved (VM walk 12-03 V-H1:
 * a 34 MB move read "0 B moved to the Trash"). Mint's `freedBytes` is the capacity it saw come back, so a move to the
 * Trash records 0 (`ActionHistoryStore.swift`, `DiskCleanRecord.freedBytes`); `movedToTrashBytes` and
 * `permanentlyDeletedBytes` say what moved, as Mint's own Work Log reads them (`FloatingSearchOverlay.workLogTitle`).
 * A run that did both is cleaned, the two sizes together. Optimize keeps `freedBytes`, the space it gave back; a record
 * from a Mint before the two sizes keeps it too, since `freedBytes` was then the size moved. A run put back is not
 * here: Mint shrinks its record by what came back and drops it once everything has (`creditDiskRestore`).
 */
export function historyPageRows(answer: HistoryAnswer | undefined): HistoryRow[] {
  if (!answer?.disk?.length) return historyRows(answer);
  return historyRows({ ...answer, disk: answer.disk.map(asMoved) });
}

function asMoved(record: MintDiskRecord): MintDiskRecord {
  const trash = record.movedToTrashBytes;
  const gone = record.permanentlyDeletedBytes;
  if (record.lossless || (trash === undefined && gone === undefined)) return record;
  const toTrash = Math.max(0, trash ?? 0);
  const deleted = Math.max(0, gone ?? 0);
  if (record.movedToTrash && record.permanentlyDeleted) {
    // Neither "moved to the Trash" nor "deleted" is true of the whole run: `historyRows` says "cleaned".
    return { ...record, freedBytes: toTrash + deleted, movedToTrash: false, permanentlyDeleted: false };
  }
  if (record.permanentlyDeleted) return { ...record, freedBytes: deleted || record.freedBytes };
  if (record.movedToTrash) return { ...record, freedBytes: toTrash };
  return record;
}
