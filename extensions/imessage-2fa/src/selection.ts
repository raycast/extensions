/**
 * Picks the list item to select when the command opens or a new code arrives
 */

export interface SelectionCandidate {
  id: string;
  /** Milliseconds since the epoch; NaN for a date that could not be parsed */
  date: number;
}

function newest(items: SelectionCandidate[]): SelectionCandidate | undefined {
  let best: SelectionCandidate | undefined;
  for (const item of items) {
    if (!best || dateOrOldest(item.date) > dateOrOldest(best.date)) best = item;
  }
  return best;
}

function dateOrOldest(date: number): number {
  return Number.isNaN(date) ? -Infinity : date;
}

/**
 * Returns the id of the item to select: the newest code or link
 * A code wins over a link that is just as new, so pressing Enter on a message that holds
 * both a code and a sign-in link pastes the code instead of opening the link
 *
 * @param codes - Items that hold a code
 * @param links - Items that hold a verification or sign-in link
 * @returns The id of the item to select, or undefined if there is none
 */
export function pickDefaultSelection(codes: SelectionCandidate[], links: SelectionCandidate[]): string | undefined {
  const code = newest(codes);
  const link = newest(links);

  if (code && link) return dateOrOldest(link.date) > dateOrOldest(code.date) ? link.id : code.id;
  return code?.id ?? link?.id;
}
