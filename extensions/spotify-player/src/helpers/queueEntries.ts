/**
 * Each row in the Queue list is one entry: the item playing now, then the upcoming ones. Spotify gives queue entries
 * no IDs, and a song can be queued more than once, so the list numbers them itself. Entry `n` of a list whose
 * numbering starts at `base` is number `base + n`.
 *
 * When the queue moves forward, the new list carries on from some entry of the old one. Starting the new numbering at
 * that entry's number gives every entry still in the list the number it had before, so the selected row can follow
 * its song as it moves up.
 */
export type QueueNumbering = { base: number; uris: (string | null)[] };

/**
 * How many entries the queue moved forward from `previous` to `next`, or undefined when `next` doesn't carry on from
 * `previous`, for example because a song was added in another app. Both list the item playing now, or null when
 * nothing is, followed by the upcoming items. When more than one move lines up, as with a song queued several times,
 * the smallest is taken: the queue moves forward one song at a time, so it has most likely moved the least.
 */
export function queueShift(previous: readonly (string | null)[], next: readonly (string | null)[]) {
  for (let shift = 0; shift < previous.length; shift++) {
    // Compare only where the lists overlap. Spotify returns about 20 upcoming items, so the new list can run past the
    // end of the old one.
    const overlap = Math.min(previous.length - shift, next.length);
    if (overlap === 0) break;
    let matches = true;
    for (let n = 0; n < overlap && matches; n++) matches = previous[shift + n] === next[n];
    if (matches) return shift;
  }
  return undefined;
}

/** `uris` lists the item playing now, or null when nothing is, followed by the upcoming items. */
export function renumberQueue(previous: QueueNumbering | undefined, uris: (string | null)[]): QueueNumbering {
  if (!previous) return { base: 0, uris };
  const shift = queueShift(previous.uris, uris);
  if (shift !== undefined) return { base: previous.base + shift, uris };
  // The queue changed some other way. Start after every number the previous list used, so no new entry takes an old
  // entry's number.
  return { base: previous.base + previous.uris.length, uris };
}

/**
 * The list item ID for the entry at `position`. It names the entry and also where it is in the list. Raycast keeps a
 * selected item selected while it moves but doesn't scroll to it, so an entry that moved needs a new ID. Selecting
 * that new ID is a change, and Raycast then scrolls to it.
 */
export function queueRowId(numbering: QueueNumbering, position: number) {
  return `queue-entry-${numbering.base + position}-row-${position}`;
}

/** The entry a list item ID belongs to, wherever it is in the list. */
export function queueEntryOf(rowId: string) {
  return rowId.replace(/-row-\d+$/, "");
}
