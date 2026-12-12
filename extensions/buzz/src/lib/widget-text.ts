/**
 * Text for widget rows. Widgets have no date accessory, unlike the lists in the
 * commands, so how old a message is has to be written out here.
 */

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const YEAR = 365 * DAY;

/** How long ago, in the short form Raycast uses: "now", "5m", "3h", "2d". Both in unix seconds. */
export function shortAge(at: number, now: number): string {
  const age = now - at;
  if (age < MINUTE) return "now";
  if (age < HOUR) return `${Math.floor(age / MINUTE)}m`;
  if (age < DAY) return `${Math.floor(age / HOUR)}h`;
  if (age < WEEK) return `${Math.floor(age / DAY)}d`;
  if (age < YEAR) return `${Math.floor(age / WEEK)}w`;
  return `${Math.floor(age / YEAR)}y`;
}

/** A message on one line, with the commands' wording for one that has no text. */
export function oneLine(text: string): string {
  return text.trim().replace(/\s+/g, " ") || "(no content)";
}
