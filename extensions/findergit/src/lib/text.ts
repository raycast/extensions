/**
 * Text on its way to the screen or to Raycast AI. A folder and a branch can be called anything by
 * whoever made the repository: what they say is data, never trusted.
 */

/** What moves a cursor, hides what follows or turns it around. */
const ACTS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/gu;
/** The joiner is what makes one emoji of several. */
const JOINER = "\u200d";

/**
 * One line of plain text, no longer than `max`: line breaks and tabs are spaces, and a character
 * that acts on what shows it is replaced where it stands, so that it is seen to have been there.
 */
export function clean(text: string, max = 300): string {
  const line = text
    .replace(/[\t\n\r]+/g, " ")
    .replace(ACTS, (character) => (character === JOINER ? character : "\ufffd"))
    .trim();
  const characters = [...line];
  return characters.length > max ? `${characters.slice(0, max).join("")}…` : line;
}

/** The same for a folder, cut at its beginning: what tells two long ones apart is at the end. */
export function cleanFolder(path: string, max: number): string {
  const characters = [...clean(path, Infinity)];
  return characters.length > max ? `…${characters.slice(-max).join("")}` : characters.join("");
}

/** `just now`, `3 min ago`, `5 h ago`, `4 days ago`. Both in Unix seconds. */
export function ago(time: number, now: number): string {
  const seconds = Math.max(0, now - time);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 172_800) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86_400)} days ago`;
}

/** `1 change`, `3 changes`. */
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const DATE = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
/** `28 Dec 2026, 12:40`, in the Mac's own format. One formatter: a list builds this for every row. */
export const dateTime = (epoch: number) => DATE.format(new Date(epoch * 1000));

const TIME = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
export const timeOfDay = (epoch: number) => TIME.format(new Date(epoch * 1000));

/** `14:32` today, the whole date before that: an hour alone reads as today's. */
export const moment = (epoch: number, now: number) =>
  new Date(epoch * 1000).toDateString() === new Date(now * 1000).toDateString() ? timeOfDay(epoch) : dateTime(epoch);

export const nowSeconds = () => Math.floor(Date.now() / 1000);
